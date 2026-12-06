import { SignaturePostsController } from "./signature-posts.controller";
import { Module } from "@nestjs/common";
import { EventsService } from "./events.service";
import { EventsController } from "./events.controller";
import { AuthModule } from "../auth/auth.module";

@Module({
  imports: [AuthModule],
  controllers: [EventsController, SignaturePostsController],
  providers: [EventsService],
  exports: [EventsService],
})
export class EventsModule {}
