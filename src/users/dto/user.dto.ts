import { IsEnum, IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import { UserStatus, Role } from "@prisma/client";

export class UpdateUserStatusDto {
  @IsEnum(UserStatus)
  status: UserStatus;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class UpdateUserRoleDto {
  @IsIn([Role.MEMBER, Role.ADMIN])
  role: Role;
}
