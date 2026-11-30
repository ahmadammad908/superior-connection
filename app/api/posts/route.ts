import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "../../lib/db";
import { getCurrentUser, requireUser } from "../../lib/auth";
import Post from "../../models/Post";
import User from "../../models/User";
import { POST_CATEGORIES, PostCategory } from "../../lib/constants";
import { revalidateTag } from "next/cache";
import { checkRateLimit } from "../../lib/rate-limit";
import { createPostSchema } from "../../lib/validators";

/* ────────────────────────────────────────────────
   FEED PROJECTION – only the fields the feed needs
   (avoids pulling the entire likes[] array per post)
   ──────────────────────────────────────────────── */
const FEED_PROJECTION = {
  authorId: 1,
  author: 1,
  content: 1,
  images: 1,
  video: 1,
  category: 1,
  tags: 1,
  isAnonymous: 1,
  isPinned: 1,
  isProfilePinned: 1,
  isAnnouncement: 1,
  likes: 1, // needed for isLiked check
  likesCount: 1,
  commentsCount: 1,
  isDeleted: 1,
  createdAt: 1,
  updatedAt: 1,
};

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    const { searchParams } = new URL(req.url);

    const category = searchParams.get("category");
    const sort = searchParams.get("sort") || "latest";
    const q = searchParams.get("q")?.trim();
    const username = searchParams.get("username")?.trim();

    // ── Cursor-based pagination ──
    const cursor = searchParams.get("cursor"); // ISO date string of last post's createdAt
    const cursorId = searchParams.get("cursorId"); // _id of last post (tiebreaker)
    const limit = Math.min(30, Math.max(1, parseInt(searchParams.get("limit") || "10", 10)));

    // Legacy offset support (profile pages etc. that still send ?page=)
    const page = parseInt(searchParams.get("page") || "0", 10);
    const useLegacyPagination = page >= 1 && !cursor;
    const skip = useLegacyPagination ? (page - 1) * limit : 0;

    const authData = await getCurrentUser(false);
    const currentUserId = authData?.userId || null;
    const isAdmin =
      currentUserId === process.env.ADMIN_CLERK_USER_ID ||
      authData?.user?.role === "admin";

    // Build filter query
    const filter: any = { isDeleted: false };

    if (category && category !== "All" && POST_CATEGORIES.includes(category as PostCategory)) {
      filter.category = category;
    }

    if (q) {
      const isHashtag = q.startsWith("#");
      const cleanTag = isHashtag ? q.toLowerCase() : `#${q.toLowerCase()}`;
      filter.$or = [
        { content: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } },
        { tags: cleanTag },
        { tags: q.toLowerCase() },
      ];
    }

    if (username) {
      const targetUser = await User.findOne({ username: username.toLowerCase() });
      if (targetUser) {
        filter.authorId = targetUser.clerkId;
      } else {
        return NextResponse.json({ posts: [], hasMore: false, total: 0 });
      }
    }

    // Build sort
    const sortOptions: any = {};
    if (username) {
      sortOptions.isProfilePinned = -1;
      sortOptions.isPinned = -1;
      sortOptions.createdAt = -1;
    } else {
      sortOptions.isPinned = -1;
      if (sort === "trending") {
        sortOptions.likesCount = -1;
        sortOptions.commentsCount = -1;
        sortOptions.createdAt = -1;
      } else {
        sortOptions.createdAt = -1;
      }
    }

    // ── Cursor condition (only for "latest" sort, non-profile feeds) ──
    if (cursor && !username && sort === "latest") {
      const cursorDate = new Date(cursor);
      if (!isNaN(cursorDate.getTime())) {
        // Posts older than the cursor, OR same createdAt but smaller _id
        filter.$and = [
          ...(filter.$and || []),
          {
            $or: [
              { createdAt: { $lt: cursorDate } },
              ...(cursorId
                ? [{ createdAt: cursorDate, _id: { $lt: cursorId } }]
                : []),
            ],
          },
        ];
      }
    }

    const fetchLimit = limit + 1;

    let query = Post.find(filter)
      .select(FEED_PROJECTION)
      .sort(sortOptions)
      .limit(fetchLimit)
      .populate("author", "name username avatar department semester role")
      .lean();

    if (useLegacyPagination) {
      query = query.skip(skip);
    }

    const [rawPosts, totalCount] = await Promise.all([
      query,
      // Only count on page 1 (or first cursor load) to save a DB call
      (!cursor && (!useLegacyPagination || page === 1))
        ? Post.countDocuments(filter)
        : Promise.resolve(-1),
    ]);

    const hasMore = rawPosts.length > limit;
    const posts = hasMore ? rawPosts.slice(0, limit) : rawPosts;
    const total = totalCount >= 0 ? totalCount : skip + posts.length + (hasMore ? 1 : 0);

    // Check user's saved posts
    let savedPostIds = new Set<string>();
    if (authData?.user?.savedPosts) {
      savedPostIds = new Set(
        authData.user.savedPosts.map((id: any) => id.toString())
      );
    }

    const formattedPosts = posts.map((post: any) => {
      const author = post.author || {};
      const isLiked = currentUserId ? post.likes?.includes(currentUserId) : false;
      const isSaved = savedPostIds.has(post._id.toString());
      const isAuthor = currentUserId === post.authorId;

      let displayAuthor = {
        name: author.name || "Student",
        username: author.username || "student",
        avatar: author.avatar || "",
        department: author.department || "",
        semester: author.semester || "",
        role: author.role || "student",
      };

      let realAuthor = undefined;

      if (post.isAnonymous) {
        if (isAdmin) {
          realAuthor = {
            name: author.name || "Unknown",
            username: author.username || "unknown",
            clerkId: post.authorId,
          };
        }
        displayAuthor = {
          name: "Anonymous Student",
          username: "anonymous",
          avatar: "",
          department: "Campus",
          semester: "",
          role: "student",
        };
      }

      return {
        _id: post._id.toString(),
        authorId: post.authorId,
        author: displayAuthor,
        realAuthor,
        content: post.content,
        images: post.images || [],
        video: post.video || "",
        category: post.category,
        tags: post.tags || [],
        isAnonymous: post.isAnonymous,
        isPinned: post.isPinned,
        isProfilePinned: Boolean(post.isProfilePinned),
        isAnnouncement: post.isAnnouncement,
        likesCount: Math.max(0, post.likesCount || 0),
        commentsCount: post.commentsCount || 0,
        isLiked,
        isSaved,
        isAuthor,
        createdAt: post.createdAt,
        updatedAt: post.updatedAt,
      };
    });

    // Build next cursor from the last post
    const lastPost = posts.length > 0 ? posts[posts.length - 1] : null;
    const nextCursor = hasMore && lastPost
      ? { cursor: (lastPost as any).createdAt, cursorId: (lastPost as any)._id.toString() }
      : null;

    return NextResponse.json({
      posts: formattedPosts,
      hasMore,
      total,
      page: useLegacyPagination ? page : undefined,
      nextCursor,
    });
  } catch (err: any) {
    console.error("GET /api/posts error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to fetch posts." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const { userId, user } = await requireUser(true);
    await connectDB();

    // ── Rate limit: 5 posts per hour ──
    const rl = await checkRateLimit(userId, "create-post", 5, 3600);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: `Slow down! You can create up to 5 posts per hour. Try again in ${rl.retryAfterSeconds} seconds.`,
        },
        { status: 429 }
      );
    }

    const body = await req.json();

    // ── Zod validation ──
    const parsed = createPostSchema.safeParse(body);
    if (!parsed.success) {
      // Zod v4: `.errors` was removed, use `.issues`
      const firstError = parsed.error.issues[0]?.message || "Invalid input.";
      return NextResponse.json({ error: firstError }, { status: 400 });
    }

    const {
      content: rawContent,
      images,
      video,
      category,
      isAnonymous,
      isAnnouncement,
      isPinned: wantsPinned,
    } = parsed.data;

    const trimmedContent = rawContent.trim();
    if (!trimmedContent && images.length === 0 && !video) {
      return NextResponse.json(
        { error: "Post must have text or media." },
        { status: 400 }
      );
    }

    const isAdmin =
      userId === process.env.ADMIN_CLERK_USER_ID || user.role === "admin";

    const finalIsAnnouncement = isAdmin ? Boolean(isAnnouncement) : false;
    const finalIsPinned = isAdmin ? Boolean(wantsPinned) : false;

    // Extract hashtags
    const rawTags: string[] = trimmedContent.match(/#[\w\d_]+/g) || [];
    const tags = Array.from(new Set(rawTags.map((t) => t.toLowerCase())));

    // Typed as PostCategory so Mongoose accepts it (plain string was rejected)
    const validCategory: PostCategory = POST_CATEGORIES.includes(
      category as PostCategory
    )
      ? (category as PostCategory)
      : "Other";

    const newPost = await Post.create({
      authorId: userId,
      author: user._id,
      content: trimmedContent,
      images: Array.isArray(images) ? images.slice(0, 4) : [],
      video: typeof video === "string" ? video : "",
      category: validCategory,
      tags,
      isAnonymous: Boolean(isAnonymous),
      isAnnouncement: finalIsAnnouncement,
      isPinned: finalIsPinned,
      likes: [],
      likesCount: 0,
      commentsCount: 0,
      isDeleted: false,
    });

    // Invalidate feed cache (Next.js 16: second argument is required)
    revalidateTag("feed", "max");

    const displayAuthor = Boolean(isAnonymous)
      ? {
          name: "Anonymous Student",
          username: "anonymous",
          avatar: "",
          department: "Campus",
          semester: "",
          role: "student",
        }
      : {
          name: user.name || "Student",
          username: user.username || "student",
          avatar: user.avatar || "",
          department: user.department || "",
          semester: user.semester || "",
          role: user.role || "student",
        };

    const realAuthor = Boolean(isAnonymous) && isAdmin
      ? {
          name: user.name || "Unknown",
          username: user.username || "unknown",
          clerkId: userId,
        }
      : undefined;

    return NextResponse.json(
      {
        message: "Post created successfully",
        post: {
          _id: newPost._id.toString(),
          authorId: newPost.authorId,
          author: displayAuthor,
          realAuthor,
          content: newPost.content,
          images: newPost.images,
          video: newPost.video,
          category: newPost.category,
          tags: newPost.tags,
          isAnonymous: newPost.isAnonymous,
          isAnnouncement: newPost.isAnnouncement,
          isPinned: newPost.isPinned,
          likesCount: 0,
          commentsCount: 0,
          isLiked: false,
          isSaved: false,
          isAuthor: true,
          createdAt: newPost.createdAt,
        },
      },
      { status: 201 }
    );
  } catch (err: any) {
    if (err instanceof Response) return err;
    console.error("POST /api/posts error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to create post." },
      { status: 500 }
    );
  }
}