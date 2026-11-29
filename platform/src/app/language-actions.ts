"use server";
import { cookies } from "next/headers";
import { isLanguage } from "@/lib/languages";
import { revalidatePath } from "next/cache";
export async function setLanguage(language: string) {
  if (!isLanguage(language)) throw new Error("Unsupported language.");
  (await cookies()).set("tournaments-language", language, { path: "/", maxAge: 31536000, sameSite: "lax", secure: process.env.NODE_ENV === "production", httpOnly: true });
  revalidatePath("/", "layout");
}
