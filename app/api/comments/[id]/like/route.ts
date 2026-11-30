import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "../../../../lib/db";
import { requireUser } from "../../../../lib/auth";
import Comment from "../../../../models/Comment";
import Notification from "../../../../models/Notification";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { userId, user } = await requireUser(true);
    await connectDB();
    const { id } = await params;

    const comment = await Comment.findOne({ _id: id, isDeleted: false }).select("likes authorId postId");
    if (!comment) {
      return NextResponse.json(
        { error: "Comment not found." },
        { status: 404 }
      );
    }

    const alreadyLiked = comment.likes.includes(userId);
    let liked = false;
    let updatedComment = null;

    if (alreadyLiked) {
      updatedComment = await Comment.findOneAndUpdate(
        { _id: id, isDeleted: false, likes: userId },
        { $pull: { likes: userId } },
        { new: true, select: "likes" }
      );
      liked = false;
    } else {
      updatedComment = await Comment.findOneAndUpdate(
        { _id: id, isDeleted: false, likes: { $ne: userId } },
        { $addToSet: { likes: userId } },
        { new: true, select: "likes" }
      );
      liked = true;
    }

    if (!updatedComment) {
      const latest = await Comment.findOne({ _id: id, isDeleted: false }).select("likes likesCount");
      if (!latest) {
        return NextResponse.json(
          { error: "Comment not found." },
          { status: 404 }
        );
      }
      const exactCount = Math.max(0, latest.likes.length);
      if (latest.likesCount !== exactCount) {
        await Comment.updateOne({ _id: id }, { $set: { likesCount: exactCount } });
      }
      return NextResponse.json({
        liked: latest.likes.includes(userId),
        likesCount: exactCount,
      });
    }

    const exactCount = Math.max(0, updatedComment.likes.length);
    await Comment.updateOne({ _id: id }, { $set: { likesCount: exactCount } });

    if (liked && comment.authorId !== userId) {
      await Notification.create({
        recipientId: comment.authorId,
        actorId: userId,
        actorName: user.name,
        actorImage: user.avatar,
        type: "like_comment",
        postId: comment.postId,
        commentId: comment._id,
        message: `${user.name} liked your comment.`,
        read: false,
      });
    }

    return NextResponse.json({
      liked,
      likesCount: exactCount,
    });
  } catch (err: any) {
    if (err instanceof Response) return err;
    console.error("POST /api/comments/[id]/like error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to update comment like." },
      { status: 500 }
    );
  }
}
