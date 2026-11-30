import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "../../../../lib/db";
import { requireUser } from "../../../../lib/auth";
import Post from "../../../../models/Post";
import Notification from "../../../../models/Notification";
import { checkRateLimit } from "../../../../lib/rate-limit";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { userId, user } = await requireUser(true);
    await connectDB();
    const { id } = await params;

    // ── Rate limit: 100 likes per hour ──
    const rl = await checkRateLimit(userId, "like-post", 100, 3600);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: `You're liking too fast! Limit is 100 likes per hour. Try again in ${rl.retryAfterSeconds} seconds.`,
        },
        { status: 429 }
      );
    }

    const post = await Post.findOne({ _id: id, isDeleted: false }).select("likes authorId");
    if (!post) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const alreadyLiked = post.likes.includes(userId);
    let liked = false;
    let updatedPost = null;

    if (alreadyLiked) {
      // Atomic unlike: only pull if userId is still present in likes
      updatedPost = await Post.findOneAndUpdate(
        { _id: id, isDeleted: false, likes: userId },
        { $pull: { likes: userId } },
        { new: true, select: "likes" }
      );
      liked = false;
    } else {
      // Atomic like: only addToSet if userId is not already in likes
      updatedPost = await Post.findOneAndUpdate(
        { _id: id, isDeleted: false, likes: { $ne: userId } },
        { $addToSet: { likes: userId } },
        { new: true, select: "likes" }
      );
      liked = true;
    }

    // If a concurrent request beat us to the toggle, return the current state
    if (!updatedPost) {
      const latest = await Post.findOne({ _id: id, isDeleted: false }).select("likes likesCount");
      if (!latest) {
        return NextResponse.json({ error: "Post not found" }, { status: 404 });
      }
      const exactCount = Math.max(0, latest.likes.length);
      if (latest.likesCount !== exactCount) {
        await Post.updateOne({ _id: id }, { $set: { likesCount: exactCount } });
      }
      return NextResponse.json({
        liked: latest.likes.includes(userId),
        likesCount: exactCount,
      });
    }

    const exactCount = Math.max(0, updatedPost.likes.length);
    await Post.updateOne({ _id: id }, { $set: { likesCount: exactCount } });

    // Create notification only when this request actually added the like
    if (liked && post.authorId !== userId) {
      await Notification.create({
        recipientId: post.authorId,
        actorId: userId,
        actorName: user.name,
        actorImage: user.avatar,
        type: "like_post",
        postId: post._id,
        message: `${user.name} liked your post.`,
        read: false,
      });
    }

    return NextResponse.json({
      liked,
      likesCount: exactCount,
    });
  } catch (err: any) {
    if (err instanceof Response) return err;
    console.error("POST /api/posts/[id]/like error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to update like status." },
      { status: 500 }
    );
  }
}
