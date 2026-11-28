import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

export { cloudinary };

export async function uploadToCloudinary(
  buffer: Buffer,
  options: {
    folder?: string;
    resource_type?: "image" | "video" | "auto";
  } = {}
): Promise<{ url: string; publicId: string; resourceType: string }> {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: options.folder || "superior-connection/media",
        resource_type: options.resource_type || "auto",
        // Auto-format & auto-quality for bandwidth savings (free tier friendly)
        fetch_format: "auto",
        quality: "auto",
      },
      (error, result) => {
        if (error) return reject(error);
        if (!result) return reject(new Error("No result from Cloudinary"));
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          resourceType: result.resource_type,
        });
      }
    );
    uploadStream.end(buffer);
  });
}

/* ── Cloudinary URL helpers ── */

/**
 * Insert transformations into an existing Cloudinary URL.
 * Works with both /image/upload/ and /video/upload/ URLs.
 */
export function cloudinaryUrl(
  url: string,
  transforms: string
): string {
  if (!url) return url;
  // Match Cloudinary upload URLs: .../image/upload/... or .../video/upload/...
  const uploadRegex = /(\/(?:image|video)\/upload\/)(v\d+\/)/;
  if (uploadRegex.test(url)) {
    return url.replace(uploadRegex, `$1${transforms}/$2`);
  }
  return url;
}

/**
 * Returns a feed-optimised thumbnail URL (small, auto-format, auto-quality).
 */
export function feedThumbnail(url: string): string {
  return cloudinaryUrl(url, "w_400,c_limit,f_auto,q_auto");
}

/**
 * Returns a full-size optimised URL (auto-format, auto-quality).
 */
export function fullSizeUrl(url: string): string {
  return cloudinaryUrl(url, "f_auto,q_auto");
}
