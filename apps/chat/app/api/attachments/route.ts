import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { ACCEPTED_ATTACHMENT_TYPES, MAX_ATTACHMENT_BYTES } from "@/lib/chat/attachments";
import { getServerViewer } from "@/lib/session";
import { getSetupStatus } from "@/lib/setup";

// Issues client tokens so attachments upload straight to Vercel Blob, bypassing request body limits.
export async function POST(request: Request) {
  const body = (await request.json()) as HandleUploadBody;

  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith("chat-attachments/")) {
          throw new Error("Invalid attachment path.");
        }

        const setupStatus = await getSetupStatus();

        if (setupStatus.storageMode !== "database" || !(await getServerViewer(setupStatus))) {
          throw new Error("Sign in to upload attachments.");
        }

        return {
          addRandomSuffix: true,
          allowedContentTypes: ACCEPTED_ATTACHMENT_TYPES.filter((type) =>
            type.startsWith("image/"),
          ),
          maximumSizeInBytes: MAX_ATTACHMENT_BYTES,
        };
      },
    });

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Upload failed." },
      { status: 400 },
    );
  }
}
