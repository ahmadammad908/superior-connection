import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "../../lib/auth";
import { uploadToCloudinary } from "../../lib/cloudinary";

// ── Size limits ──
const IMAGE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const VIDEO_MAX_BYTES = 15 * 1024 * 1024; // 15 MB (keep low for free tier)
const VIDEO_MAX_DURATION_SEC = 30;

// ── Video feature flag ──
const VIDEO_ENABLED = process.env.NEXT_PUBLIC_ENABLE_VIDEO !== "false";

export async function POST(req: NextRequest) {
  try {
    await requireUser(true);

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const mediaType = (formData.get("type") as string) || "auto";

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const mime = file.type;
    const isImage = mime.startsWith("image/");
    const isVideo = mime.startsWith("video/");

    if (!isImage && !isVideo) {
      return NextResponse.json(
        { error: "Invalid file type. Only images and videos are supported." },
        { status: 400 }
      );
    }

    // ── Video feature gate ──
    if (isVideo && !VIDEO_ENABLED) {
      return NextResponse.json(
        { error: "Video uploads are currently disabled by the administrator." },
        { status: 400 }
      );
    }

    // ── Size validation ──
    if (isImage && file.size > IMAGE_MAX_BYTES) {
      return NextResponse.json(
        { error: "Image must be under 5 MB." },
        { status: 400 }
      );
    }
    if (isVideo && file.size > VIDEO_MAX_BYTES) {
      return NextResponse.json(
        {
          error: `Video must be under ${VIDEO_MAX_BYTES / (1024 * 1024)} MB and no longer than ${VIDEO_MAX_DURATION_SEC} seconds.`,
        },
        { status: 400 }
      );
    }

    // ── Image-only MIME validation ──
    if (isImage) {
      const allowedImageTypes = [
        "image/jpeg",
        "image/png",
        "image/gif",
        "image/webp",
        "image/avif",
      ];
      if (!allowedImageTypes.includes(mime)) {
        return NextResponse.json(
          { error: "Only JPEG, PNG, GIF, WebP and AVIF images are allowed." },
          { status: 400 }
        );
      }
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const folder = isVideo
      ? "superior-connection/videos"
      : "superior-connection/images";

    const uploadResult = await uploadToCloudinary(buffer, {
      folder,
      resource_type: isVideo ? "video" : "image",
    });

    return NextResponse.json({
      url: uploadResult.url,
      resourceType: uploadResult.resourceType,
    });
  } catch (err: any) {
    if (err instanceof Response) return err;
    console.error("Upload error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to upload file." },
      { status: 500 }
    );
  }
}
