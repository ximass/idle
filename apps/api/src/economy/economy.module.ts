import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { EquipmentService } from "./equipment.service.js";
import { InventoryController } from "./inventory.controller.js";

@Module({
  imports: [AuthModule],
  controllers: [InventoryController],
  providers: [EquipmentService],
  exports: [EquipmentService],
})
export class EconomyModule {}
