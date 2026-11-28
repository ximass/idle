import { type DynamicModule, Module } from "@nestjs/common";
import { DatabaseService } from "../db/database.service.js";
import { type ActivityRuntime, ActivitiesService } from "./activities.service.js";

@Module({})
class ActivitiesModule {}

export function connectActivities(runtime: ActivityRuntime): DynamicModule {
  return {
    module: ActivitiesModule,
    global: true,
    providers: [{ provide: ActivitiesService, inject: [DatabaseService],
      useFactory: (database: DatabaseService) => new ActivitiesService(database, runtime) }],
    exports: [ActivitiesService],
  };
}
