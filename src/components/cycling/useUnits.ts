import {
  computed,
  inject,
  provide,
  ref,
  type ComputedRef,
  type InjectionKey,
  type Ref,
} from "vue";
import {
  distanceUnit,
  elevationUnit,
  formatClock,
  formatCommuteTotals,
  formatDistance,
  formatDuration,
  formatElevation,
  formatMonthSummary,
  formatSpeed,
  speedUnit,
} from "./format";
import type { CommuteSummary, MonthStats } from "@/activity/types";
import type { Units } from "./types";

const unitsKey: InjectionKey<Ref<Units>> = Symbol("cycling-units");

export function provideUnits(units: Ref<Units>): void {
  provide(unitsKey, units);
}

/**
 * Reads the unit preference the root view provides. Falls back to a standalone
 * imperial ref so any component still renders when mounted on its own, which is
 * how every story below the root mounts it.
 */
export interface UnitFormatters {
  units: Ref<Units>;
  distanceUnit: ComputedRef<string>;
  elevationUnit: ComputedRef<string>;
  speedUnit: ComputedRef<string>;
  formatDistance: (miles: number) => string;
  formatElevation: (feet: number) => string;
  formatSpeed: (mph: number) => string;
  formatMonthSummary: (month: MonthStats) => string;
  formatCommuteTotals: (commutes: CommuteSummary) => string;
  formatDuration: (seconds: number) => string;
  formatClock: (seconds: number) => string;
}

export function useUnits(): UnitFormatters {
  const units = inject(unitsKey, () => ref<Units>("imperial"), true);

  return {
    units,
    distanceUnit: computed(() => distanceUnit(units.value)),
    elevationUnit: computed(() => elevationUnit(units.value)),
    speedUnit: computed(() => speedUnit(units.value)),
    formatDistance: (miles) => formatDistance(miles, units.value),
    formatElevation: (feet) => formatElevation(feet, units.value),
    formatSpeed: (mph) => formatSpeed(mph, units.value),
    formatMonthSummary: (month) => formatMonthSummary(month, units.value),
    formatCommuteTotals: (commutes) =>
      formatCommuteTotals(commutes, units.value),
    formatDuration,
    formatClock,
  };
}
