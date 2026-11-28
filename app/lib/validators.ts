import { z } from "zod";
import { POST_CATEGORIES } from "./constants";

/* ── Create Post ── */
export const createPostSchema = z.object({
  content: z
    .string()
    .max(4000, "Post content cannot exceed 4000 characters.")
    .default(""),
  images: z
    .array(z.string().url())
    .max(4, "Maximum 4 images allowed per post.")
    .default([]),
  video: z.string().default(""),
  category: z
    .enum(POST_CATEGORIES as unknown as [string, ...string[]])
    .default("Other"),
  isAnonymous: z.boolean().default(false),
  isAnnouncement: z.boolean().default(false),
  isPinned: z.boolean().default(false),
});

/* ── Create Comment ── */
export const createCommentSchema = z.object({
  postId: z.string().min(1, "postId is required"),
  body: z
    .string()
    .min(1, "Comment cannot be empty.")
    .max(1000, "Comment cannot exceed 1000 characters."),
  parentId: z.string().optional().nullable(),
  replyToName: z.string().optional().default(""),
});
