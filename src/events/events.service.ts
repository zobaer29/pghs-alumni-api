import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { cleanHtml } from "../common/html";
import { pagination } from "../common/pagination";

@Injectable()
export class EventsService {
  constructor(private prisma: PrismaService) {}

  async getRegistration(eventId: string, userId: string) {
    const registration = await this.prisma.eventRegistration.findUnique({
      where: { userId_eventId: { userId, eventId } },
    });
    return { registered: Boolean(registration) };
  }

  async register(eventId: string, userId: string) {
    await this.getEventById(eventId);
    await this.prisma.eventRegistration.upsert({
      where: { userId_eventId: { userId, eventId } },
      create: { userId, eventId },
      update: {},
    });
    return { registered: true };
  }

  async unregister(eventId: string, userId: string) {
    await this.prisma.eventRegistration.deleteMany({
      where: { userId, eventId },
    });
    return { registered: false };
  }

  private validateDates(
    startsAt: Date | string,
    endsAt?: Date | string | null,
  ) {
    if (endsAt && new Date(endsAt) < new Date(startsAt))
      throw new BadRequestException("End date must be after start date.");
  }

  async getEvents(page?: string, limit?: string) {
    const { skip, limitNum } = pagination(page, limit);
    return this.prisma.event.findMany({
      skip,
      take: limitNum,

      select: {
        id: true,
        title: true,
        startsAt: true,
        endsAt: true,
        coverUrl: true,
        createdAt: true,
        location: true,
      },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
    });
  }

  async getEventById(id: string) {
    const item = await this.prisma.event.findUnique({ where: { id } });
    if (!item) throw new NotFoundException("Event not found.");
    return { ...item, description: cleanHtml(item.description) };
  }

  async createEvent(data: Prisma.EventUncheckedCreateInput) {
    this.validateDates(data.startsAt, data.endsAt);
    return this.prisma.event.create({
      data: { ...data, description: cleanHtml(data.description) },
    });
  }

  async updateEvent(
    id: string,
    data: Partial<
      Omit<Prisma.EventUncheckedCreateInput, "id" | "createdAt" | "createdById">
    >,
  ) {
    const existing = await this.getEventById(id);
    this.validateDates(
      data.startsAt ?? existing.startsAt,
      data.endsAt === undefined ? existing.endsAt : data.endsAt,
    );
    return this.prisma.event.update({
      where: { id },
      data: {
        ...data,
        description:
          data.description === undefined
            ? undefined
            : cleanHtml(data.description),
      },
    });
  }

  async deleteEvent(id: string) {
    await this.prisma.event.delete({ where: { id } });
    return { message: "Event deleted successfully." };
  }

  async getCampaigns(page?: string, limit?: string) {
    const { skip, limitNum } = pagination(page, limit);
    return this.prisma.campaign.findMany({
      skip,
      take: limitNum,
      where: { isActive: true },
      select: {
        id: true,
        title: true,
        startsAt: true,
        endsAt: true,
        coverUrl: true,
        createdAt: true,
        goalAmount: true,
        raisedAmount: true,
        isActive: true,
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
  }

  async getCampaignById(id: string) {
    const item = await this.prisma.campaign.findUnique({ where: { id } });
    if (!item) throw new NotFoundException("Campaign not found.");
    return { ...item, description: cleanHtml(item.description) };
  }

  async createCampaign(data: Prisma.CampaignUncheckedCreateInput) {
    this.validateDates(data.startsAt, data.endsAt);
    return this.prisma.campaign.create({
      data: { ...data, description: cleanHtml(data.description) },
    });
  }

  async updateCampaign(
    id: string,
    data: Partial<
      Omit<
        Prisma.CampaignUncheckedCreateInput,
        "id" | "createdAt" | "createdById"
      >
    >,
  ) {
    const existing = await this.getCampaignById(id);
    this.validateDates(
      data.startsAt ?? existing.startsAt,
      data.endsAt === undefined ? existing.endsAt : data.endsAt,
    );
    return this.prisma.campaign.update({
      where: { id },
      data: {
        ...data,
        description:
          data.description === undefined
            ? undefined
            : cleanHtml(data.description),
      },
    });
  }

  async deleteCampaign(id: string) {
    await this.prisma.campaign.delete({ where: { id } });
    return { message: "Campaign deleted successfully." };
  }
}
