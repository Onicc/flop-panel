import type { AppConfig } from "../config";
import type { Repository } from "../db/repository";
import type { CollectorStatus } from "../../shared/types";
import type { AppLogger } from "../logger";

export interface CollectorLike {
  getStatus(): CollectorStatus;
  refreshAll(): Promise<void>;
  refreshOne(address: string): Promise<void>;
}

export interface RouteDeps {
  config: AppConfig;
  repo: Repository;
  collector: CollectorLike;
  logger: AppLogger;
}
