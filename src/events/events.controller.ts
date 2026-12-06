import { ApprovedGuard } from "../auth/guards/approved.guard";
import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Param,
  Body,
  Query,
  Header,
  UseGuards,
} from "@nestjs/common";
import { PageQueryDto } from "../common/query.dto";
import {
  CreateEventDto,
  UpdateEventDto,
  CreateCampaignDto,
  UpdateCampaignDto,
} from "./dto/event.dto";
import { EventsService } from "./events.service";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { Roles } from "../auth/decorators/roles.decorator";
import { GetUser } from "../auth/decorators/get-user.decorator";
import { Role } from "@prisma/client";

@Controller("api")
export class EventsController {
  constructor(private eventsService: EventsService) {}

  @Header("Cache-Control", "public, max-age=30, stale-while-revalidate=60")
  @Get("events")
  async getEvents(@Query() query: PageQueryDto) {
    return this.eventsService.getEvents(query.page, query.limit);
  }

  @UseGuards(JwtAuthGuard, ApprovedGuard)
  @Get("events/:id/rsvp")
  getRegistration(@Param("id") id: string, @GetUser("userId") userId: string) {
    return this.eventsService.getRegistration(id, userId);
  }

  @UseGuards(JwtAuthGuard, ApprovedGuard)
  @Post("events/:id/rsvp")
  register(@Param("id") id: string, @GetUser("userId") userId: string) {
    return this.eventsService.register(id, userId);
  }

  @UseGuards(JwtAuthGuard, ApprovedGuard)
  @Delete("events/:id/rsvp")
  unregister(@Param("id") id: string, @GetUser("userId") userId: string) {
    return this.eventsService.unregister(id, userId);
  }

  @Get("events/:id")
  async getEventById(@Param("id") id: string) {
    return this.eventsService.getEventById(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post("events")
  async createEvent(
    @Body() body: CreateEventDto,
    @GetUser("userId") userId: string,
  ) {
    return this.eventsService.createEvent({
      ...body,
      startsAt: new Date(body.startsAt),
      endsAt: body.endsAt ? new Date(body.endsAt) : undefined,
      createdById: userId,
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Patch("events/:id")
  async updateEvent(@Param("id") id: string, @Body() body: UpdateEventDto) {
    return this.eventsService.updateEvent(id, {
      ...body,
      startsAt:
        body.startsAt !== undefined ? new Date(body.startsAt) : undefined,
      endsAt:
        body.endsAt === undefined
          ? undefined
          : body.endsAt
            ? new Date(body.endsAt)
            : null,
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Put("events/:id")
  async updateEventPut(@Param("id") id: string, @Body() body: UpdateEventDto) {
    return this.updateEvent(id, body);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Delete("events/:id")
  async deleteEvent(@Param("id") id: string) {
    return this.eventsService.deleteEvent(id);
  }

  @Header("Cache-Control", "public, max-age=30, stale-while-revalidate=60")
  @Get("campaigns")
  async getCampaigns(@Query() query: PageQueryDto) {
    return this.eventsService.getCampaigns(query.page, query.limit);
  }

  @Get("campaigns/:id")
  async getCampaignById(@Param("id") id: string) {
    return this.eventsService.getCampaignById(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post("campaigns")
  async createCampaign(@Body() body: CreateCampaignDto) {
    return this.eventsService.createCampaign({
      ...body,
      startsAt: new Date(body.startsAt),
      endsAt: body.endsAt ? new Date(body.endsAt) : undefined,
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Patch("campaigns/:id")
  async updateCampaign(
    @Param("id") id: string,
    @Body() body: UpdateCampaignDto,
  ) {
    return this.eventsService.updateCampaign(id, {
      ...body,
      startsAt:
        body.startsAt !== undefined ? new Date(body.startsAt) : undefined,
      endsAt:
        body.endsAt === undefined
          ? undefined
          : body.endsAt
            ? new Date(body.endsAt)
            : null,
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Put("campaigns/:id")
  async updateCampaignPut(
    @Param("id") id: string,
    @Body() body: UpdateCampaignDto,
  ) {
    return this.updateCampaign(id, body);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Delete("campaigns/:id")
  async deleteCampaign(@Param("id") id: string) {
    return this.eventsService.deleteCampaign(id);
  }
}
