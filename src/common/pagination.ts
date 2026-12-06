import { BadRequestException } from "@nestjs/common";

export function pagination(page: unknown = 1, limit: unknown = 20) {
  const parse = (value: unknown, fallback: number) => {
    if (value === undefined) return fallback;
    if (
      !/^\d+$/.test(String(value)) ||
      !Number.isSafeInteger(Number(value)) ||
      Number(value) < 1
    ) {
      throw new BadRequestException(
        "Pagination values must be positive integers.",
      );
    }
    return Number(value);
  };
  const pageNum = parse(page, 1);
  const limitNum = Math.min(parse(limit, 20), 100);
  const skip = (pageNum - 1) * limitNum;
  if (!Number.isSafeInteger(skip) || skip > 2147483647)
    throw new BadRequestException("Page is too large.");
  return { pageNum, limitNum, skip };
}
