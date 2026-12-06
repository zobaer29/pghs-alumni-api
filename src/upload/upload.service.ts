import {
  Injectable,
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";
import sharp from "sharp";
import { uploadToImgBB } from "../utils/imgbb";

@Injectable()
export class UploadService {
  private active = 0;

  async uploadImage(imagePayload: string) {
    if (this.active >= 4)
      throw new ServiceUnavailableException("Uploads busy. Try again shortly.");
    if (
      typeof imagePayload !== "string" ||
      imagePayload.length > 7 * 1024 * 1024
    ) {
      throw new BadRequestException("Image must be at most 5 MB.");
    }
    const match = imagePayload.match(
      /^(?:data:image\/(?:jpeg|png|webp);base64,)?([A-Za-z0-9+/]+={0,2})$/,
    );
    if (!match)
      throw new BadRequestException("Upload a base64 JPEG, PNG or WebP image.");
    this.active++;
    try {
      const bytes = Buffer.from(match[1], "base64");
      if (
        bytes.length > 5 * 1024 * 1024 ||
        bytes.toString("base64") !== match[1]
      ) {
        throw new BadRequestException("Invalid image or image exceeds 5 MB.");
      }
      let encoded: Buffer;
      try {
        const image = sharp(bytes, {
          limitInputPixels: 20000000,
          failOn: "warning",
        });
        const metadata = await image.metadata();
        if (
          !["jpeg", "png", "webp"].includes(metadata.format) ||
          (metadata.pages ?? 1) > 1
        )
          throw new Error("Unsupported image");
        // Decode and re-encode to reject malformed images and remove embedded metadata.
        encoded = await image
          .rotate()
          .resize({
            width: 2400,
            height: 2400,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 82 })
          .toBuffer();
      } catch {
        throw new BadRequestException(
          "Invalid image. Use a static JPEG, PNG or WebP up to 20 megapixels.",
        );
      }
      const url = await uploadToImgBB(encoded.toString("base64"));
      return { message: "Image uploaded successfully.", url };
    } finally {
      this.active--;
    }
  }
}
