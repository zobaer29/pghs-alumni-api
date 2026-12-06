import {
  BadGatewayException,
  GatewayTimeoutException,
  ServiceUnavailableException,
} from "@nestjs/common";
/**
 * Helper utility to upload images to ImgBB API
 */

export interface ImgBBResponse {
  data: {
    id: string;
    title: string;
    url_viewer: string;
    url: string;
    display_url: string;
    width: string;
    height: string;
    size: string;
    time: string;
    expiration: string;
    image: {
      filename: string;
      name: string;
      mime: string;
      extension: string;
      url: string;
    };
    thumb?: {
      url: string;
    };
    delete_url: string;
  };
  success: boolean;
  status: number;
}

export const uploadToImgBB = async (base64OrUrl: string): Promise<string> => {
  const apiKey = process.env.IMGBB_API_KEY;

  if (!apiKey) {
    throw new ServiceUnavailableException(
      "Image uploads are temporarily unavailable.",
    );
  }

  // Remove data:image/...;base64, prefix if present
  const cleanBase64 = base64OrUrl.replace(/^data:image\/\w+;base64,/, "");

  const formData = new URLSearchParams();
  formData.append("image", cleanBase64);

  let response: Response;
  try {
    response = await fetch(`https://api.imgbb.com/1/upload?key=${apiKey}`, {
      method: "POST",
      signal: AbortSignal.timeout(15000),
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formData.toString(),
    });
  } catch (error) {
    if (
      error instanceof Error &&
      ["AbortError", "TimeoutError"].includes(error.name)
    )
      throw new GatewayTimeoutException(
        "Image service timed out. Please retry.",
      );
    throw new BadGatewayException("Image service is unavailable.");
  }

  if (!response.ok) {
    throw new BadGatewayException("Image service rejected the upload.");
  }

  const result = (await response.json()) as ImgBBResponse;

  if (!result.success || !result.data?.url) {
    throw new BadGatewayException(
      "Image service did not return a valid image.",
    );
  }

  let url: URL;
  try {
    url = new URL(result.data.url);
  } catch {
    throw new BadGatewayException("Image service returned an invalid URL.");
  }
  if (url.protocol !== "https:")
    throw new BadGatewayException("Image service returned an insecure URL.");
  return url.toString();
};
