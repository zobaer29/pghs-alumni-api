import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { Transform, Type } from "class-transformer";
import { GuestMessageStatus, UserStatus } from "@prisma/client";

export class PageQueryDto {
  @IsOptional() @Matches(/^[1-9]\d*$/) page?: string;
  @IsOptional() @Matches(/^[1-9]\d*$/) limit?: string;
}
export class UsersQueryDto extends PageQueryDto {
  @IsOptional() @IsEnum(UserStatus) status?: UserStatus;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1950)
  @Max(2100)
  batchYear?: number;
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  search?: string;
}
export class GuestMessagesQueryDto extends PageQueryDto {
  @IsOptional() @IsEnum(GuestMessageStatus) status?: GuestMessageStatus;
}
export class FeedQueryDto extends PageQueryDto {
  @IsOptional() @Matches(/^(all|mine)$/) scope?: "all" | "mine";
}
