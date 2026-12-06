import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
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

export class CreateEventDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title: string;
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(80000)
  description: string;
  @IsDateString()
  startsAt: string;
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsDateString()
  endsAt?: string | null;
  @Transform(({ value }) => (value === "" ? null : value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUrl({ protocols: ["https", "http"], require_protocol: true })
  @MaxLength(2048)
  coverUrl?: string | null;
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(20)
  @IsUrl(
    { protocols: ["https", "http"], require_protocol: true },
    { each: true },
  )
  @MaxLength(2048, { each: true })
  images?: string[];
  @Transform(({ value }) => (value === "" ? null : value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUrl({ protocols: ["https", "http"], require_protocol: true })
  @MaxLength(2048)
  youtubeUrl?: string | null;
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(300)
  location?: string | null;
}

export class UpdateEventDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title?: string;
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(80000)
  description?: string;
  @ValidateIf((_, value) => value !== undefined)
  @IsDateString()
  startsAt?: string;
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsDateString()
  endsAt?: string | null;
  @Transform(({ value }) => (value === "" ? null : value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUrl({ protocols: ["https", "http"], require_protocol: true })
  @MaxLength(2048)
  coverUrl?: string | null;
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(20)
  @IsUrl(
    { protocols: ["https", "http"], require_protocol: true },
    { each: true },
  )
  @MaxLength(2048, { each: true })
  images?: string[];
  @Transform(({ value }) => (value === "" ? null : value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUrl({ protocols: ["https", "http"], require_protocol: true })
  @MaxLength(2048)
  youtubeUrl?: string | null;
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString()
  @MaxLength(300)
  location?: string | null;
}

export class CreateCampaignDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title: string;
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(80000)
  description: string;
  @IsDateString()
  startsAt: string;
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsDateString()
  endsAt?: string | null;
  @Transform(({ value }) => (value === "" ? null : value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUrl({ protocols: ["https", "http"], require_protocol: true })
  @MaxLength(2048)
  coverUrl?: string | null;
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(20)
  @IsUrl(
    { protocols: ["https", "http"], require_protocol: true },
    { each: true },
  )
  @MaxLength(2048, { each: true })
  images?: string[];
  @Transform(({ value }) => (value === "" ? null : value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUrl({ protocols: ["https", "http"], require_protocol: true })
  @MaxLength(2048)
  youtubeUrl?: string | null;
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  goalAmount?: number | null;
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  raisedAmount?: number;
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCampaignDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title?: string;
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(80000)
  description?: string;
  @ValidateIf((_, value) => value !== undefined)
  @IsDateString()
  startsAt?: string;
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsDateString()
  endsAt?: string | null;
  @Transform(({ value }) => (value === "" ? null : value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUrl({ protocols: ["https", "http"], require_protocol: true })
  @MaxLength(2048)
  coverUrl?: string | null;
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(20)
  @IsUrl(
    { protocols: ["https", "http"], require_protocol: true },
    { each: true },
  )
  @MaxLength(2048, { each: true })
  images?: string[];
  @Transform(({ value }) => (value === "" ? null : value))
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUrl({ protocols: ["https", "http"], require_protocol: true })
  @MaxLength(2048)
  youtubeUrl?: string | null;
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  goalAmount?: number | null;
  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  raisedAmount?: number;
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}
