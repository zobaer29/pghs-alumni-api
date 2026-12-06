import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from "class-validator";
import { Transform } from "class-transformer";

export class UpdateProfileDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(200)
  @MinLength(2)
  fullName?: string;
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(1950)
  @Max(2100)
  batchYear?: number;
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(200)
  rollNumber?: string;
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(2000)
  bio?: string;
  @Transform(({ value }) => (value === "" ? null : value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUrl({ protocols: ["https", "http"], require_protocol: true })
  @MaxLength(2048)
  photoUrl?: string | null;
  @Transform(({ value }) => (value === "" ? null : value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUrl({ protocols: ["https", "http"], require_protocol: true })
  @MaxLength(2048)
  coverPhotoUrl?: string | null;
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(200)
  occupation?: string;
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(200)
  organization?: string;
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(200)
  city?: string;
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(200)
  country?: string;
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  skills?: string[];
  @Transform(({ value }) => (value === "" ? null : value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUrl({ protocols: ["https", "http"], require_protocol: true })
  @MaxLength(2048)
  linkedinUrl?: string | null;
  @Transform(({ value }) => (value === "" ? null : value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUrl({ protocols: ["https", "http"], require_protocol: true })
  @MaxLength(2048)
  facebookUrl?: string | null;
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  isMentor?: boolean;
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(200)
  phone?: string;
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  hidePhone?: boolean;
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  hideEmail?: boolean;
}
