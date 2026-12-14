//! Select a single precompiled transport program and the matching launch
//! strategy. Group modes sharing PTX so a temporal experiment cannot drift
//! to another material model by accident. The match is exhaustive.
use super::pipeline::*;
use crate::scene::{Diagnostic, Experiment, Job};

#[derive(Clone, Copy, Default)]
pub(super) struct Kernel {
    pub source: &'static [u8],
    pub compact: bool,
    pub temporal: bool,
    pub vary_seed: bool,
}

fn path(source: &'static [u8]) -> Kernel {
    Kernel {
        source,
        ..Kernel::default()
    }
}
fn queue(source: &'static [u8], temporal: bool) -> Kernel {
    Kernel {
        compact: true,
        temporal,
        ..path(source)
    }
}

impl Kernel {
    fn select(which: Experiment) -> Self {
        use Experiment::*;
        match which {
            Default | Fixed | Serial | Rebuild | NoDenoise => path(PTX),
            Ser | Tiled | Joint | JointTiled | Wide | Narrow | Regs64 | Regs96 | Regs128 => {
                path(PTX)
            }
            EarlySer => path(EARLY_SER_PTX),
            Shadow => path(SHADOW_PTX),
            Regroup => path(REGROUP_PTX),
            Irradiance => path(CACHE_PTX),
            Caustic => path(BALL_PTX),
            Guides => path(GUIDES_PTX),
            Inlay => path(INLAY_PTX),
            Optics => path(OPTICS_PTX),
            Panels => path(PANELS_PTX),
            Packed => path(PACKED_PTX),
            Grain => path(GRAIN_PTX),
            Limits => path(LIMITS_PTX),
            Reflection => path(REFLECT_PTX),
            Roulette => path(ROULETTE_PTX),
            Single => path(SINGLE_PTX),
            // Same machine code, either a zero pass boundary or continuation lists.
            Hold => path(COMPACT_PTX),
            Compact => queue(COMPACT_PTX, false),
            Layered => path(LAYERED_PTX),
            Priority | Spread | Temporal => Self {
                temporal: which == Temporal,
                ..path(PRIORITY_PTX)
            },
            Lean => path(LEAN_PTX),
            Fine => path(FINE_PTX),
            Pigment => path(PIGMENT_PTX),
            PigmentPriority | PigmentTemporal => Self {
                temporal: which == PigmentTemporal,
                ..path(IMPORTANCE_PTX)
            },
            PigmentFine => path(FILM_PTX),
            PigmentImpact => path(IMPACT_PTX),
            PigmentEarly => path(SHORT_PTX),
            PigmentCache => path(STATIC_PTX),
            PigmentHold => path(SEQUENCE_PTX),
            PigmentQueue => queue(SEQUENCE_PTX, false),
            View => path(VIEW_PTX),
            Microglass => path(MICRO_PTX),
            GlassFilter => path(GLASS_FILTER_PTX),
            Regularized => path(REGULAR_PTX),
            Connect => path(CONNECT_PTX),
            ConnectAll => path(CONNECT_ALL_PTX),
            Unsplit => path(UNSPLIT_PTX),
            Balance => path(BALANCE_PTX),
            BalanceAll => path(BALANCE_ALL_PTX),
            Mixed => path(MIXED_PTX),
            BalanceGlass => path(BALANCE_GLASS_PTX),
            ViewGlass => path(VIEW_GLASS_PTX),
            ViewAll => path(VIEW_ALL_PTX),
            ReciprocalGlass => path(RECIPROCAL_GLASS_PTX),
            ReciprocalAll => path(RECIPROCAL_ALL_PTX),
            QuickQueue | QuickTemporal => queue(QUICK_PTX, which == QuickTemporal),
            FinishQueue => queue(FINISH_PTX, false),
            StudioQueue | StudioTemporal => queue(STUDIO_PTX, which == StudioTemporal),
            Closed => path(CLOSED_PTX),
            ClosedGlass => path(CLOSED_GLASS_PTX),
            ClosedSoft => path(CLOSED_SOFT_PTX),
            ClosedAll => path(CLOSED_ALL_PTX),
            HoldBudgetQueue => queue(HOLD_BUDGET_QUEUE_PTX, false),
            SeparateQueue => queue(CLOSED_QUEUE_PTX, false),
            ClosedQueue | ClosedTemporal => queue(CLOSED_QUEUE_PTX, which == ClosedTemporal),
            ClosedFineQueue | ClosedFineTemporal => {
                queue(CLOSED_FINE_QUEUE_PTX, which == ClosedFineTemporal)
            }
            ClosedSoftQueue | ClosedSoftTemporal => {
                queue(CLOSED_SOFT_QUEUE_PTX, which == ClosedSoftTemporal)
            }
            ClosedSoftFineQueue | ClosedSoftFineTemporal => {
                queue(CLOSED_SOFT_FINE_QUEUE_PTX, which == ClosedSoftFineTemporal)
            }
            ClosedGlassQueue | ClosedGlassTemporal => {
                queue(CLOSED_GLASS_QUEUE_PTX, which == ClosedGlassTemporal)
            }
            ClosedGlassFineQueue | ClosedGlassFineTemporal => queue(
                CLOSED_GLASS_FINE_QUEUE_PTX,
                which == ClosedGlassFineTemporal,
            ),
            ClosedAllQueue | ClosedAllTemporal => {
                queue(CLOSED_ALL_QUEUE_PTX, which == ClosedAllTemporal)
            }
            ClosedAllFineQueue | ClosedAllFineTemporal => {
                queue(CLOSED_ALL_FINE_QUEUE_PTX, which == ClosedAllFineTemporal)
            }
            FootprintQueue | FootprintTemporal => {
                queue(FOOTPRINT_QUEUE_PTX, which == FootprintTemporal)
            }
            FootprintSparseQueue | FootprintSparseTemporal => {
                queue(FOOTPRINT_SPARSE_QUEUE_PTX, which == FootprintSparseTemporal)
            }
            FootprintFineQueue | FootprintFineTemporal => {
                queue(FOOTPRINT_FINE_QUEUE_PTX, which == FootprintFineTemporal)
            }
            FootprintSoftQueue | FootprintSoftTemporal => {
                queue(FOOTPRINT_SOFT_QUEUE_PTX, which == FootprintSoftTemporal)
            }
            PackedLightQueue | PackedLightTemporal => {
                queue(PACKED_LIGHT_QUEUE_PTX, which == PackedLightTemporal)
            }
            HalfQueue | HalfTemporal => queue(HALF_QUEUE_PTX, which == HalfTemporal),
            HalfPackedQueue | HalfPackedTemporal => {
                queue(HALF_PACKED_QUEUE_PTX, which == HalfPackedTemporal)
            }
            HalfFineQueue | HalfFineTemporal => {
                queue(HALF_FINE_QUEUE_PTX, which == HalfFineTemporal)
            }
            WarpedQueue | WarpedTemporal => queue(WARPED_QUEUE_PTX, which == WarpedTemporal),
            HalfWarpQueue | HalfWarpTemporal => {
                queue(HALF_WARP_QUEUE_PTX, which == HalfWarpTemporal)
            }
            BrightWarpQueue | BrightWarpTemporal => {
                queue(BRIGHT_WARP_QUEUE_PTX, which == BrightWarpTemporal)
            }
            AngularQueue | AngularTemporal => queue(ANGULAR_QUEUE_PTX, which == AngularTemporal),
            BrightAngularQueue | BrightAngularTemporal => {
                queue(BRIGHT_ANGULAR_QUEUE_PTX, which == BrightAngularTemporal)
            }
            NearQueue | NearTemporal => queue(NEAR_QUEUE_PTX, which == NearTemporal),
            NearHalfQueue | NearHalfTemporal => {
                queue(NEAR_HALF_QUEUE_PTX, which == NearHalfTemporal)
            }
            NearWarpQueue | NearWarpTemporal => {
                queue(NEAR_WARP_QUEUE_PTX, which == NearWarpTemporal)
            }
            NearAngleQueue | NearAngleTemporal => {
                queue(NEAR_ANGLE_QUEUE_PTX, which == NearAngleTemporal)
            }
            SoftFilterQueue | SoftFilterTemporal => {
                queue(SOFT_FILTER_QUEUE_PTX, which == SoftFilterTemporal)
            }
            LightFilterQueue | LightFilterTemporal => {
                queue(LIGHT_FILTER_QUEUE_PTX, which == LightFilterTemporal)
            }
            PanelGlassQueue | PanelGlassTemporal => {
                queue(PANEL_GLASS_QUEUE_PTX, which == PanelGlassTemporal)
            }
            PanelAllQueue | PanelAllTemporal => {
                queue(PANEL_ALL_QUEUE_PTX, which == PanelAllTemporal)
            }
            PanelSoftQueue | PanelSoftTemporal => {
                queue(PANEL_SOFT_QUEUE_PTX, which == PanelSoftTemporal)
            }
            ReliefQueue | ReliefTemporal => queue(RELIEF_QUEUE_PTX, which == ReliefTemporal),
            WeightedQueue | WeightedTemporal => {
                queue(WEIGHTED_QUEUE_PTX, which == WeightedTemporal)
            }
            WeightedPrimaryQueue | WeightedPrimaryTemporal => {
                queue(WEIGHTED_PRIMARY_QUEUE_PTX, which == WeightedPrimaryTemporal)
            }
            WeightedSoftQueue | WeightedSoftTemporal => {
                queue(WEIGHTED_SOFT_QUEUE_PTX, which == WeightedSoftTemporal)
            }
            WeightedSoftPrimaryQueue | WeightedSoftPrimaryTemporal => queue(
                WEIGHTED_SOFT_PRIMARY_QUEUE_PTX,
                which == WeightedSoftPrimaryTemporal,
            ),
            WeightedGlassQueue | WeightedGlassTemporal => {
                queue(WEIGHTED_GLASS_QUEUE_PTX, which == WeightedGlassTemporal)
            }
            WeightedGlassPrimaryQueue | WeightedGlassPrimaryTemporal => queue(
                WEIGHTED_GLASS_PRIMARY_QUEUE_PTX,
                which == WeightedGlassPrimaryTemporal,
            ),
            WeightedFineQueue | WeightedFineTemporal => {
                queue(WEIGHTED_FINE_QUEUE_PTX, which == WeightedFineTemporal)
            }
            WeightedFinePrimaryQueue | WeightedFinePrimaryTemporal => queue(
                WEIGHTED_FINE_PRIMARY_QUEUE_PTX,
                which == WeightedFinePrimaryTemporal,
            ),
            ScrambleQueue | ScrambleTemporal => Self {
                vary_seed: true,
                ..queue(CLOSED_QUEUE_PTX, which == ScrambleTemporal)
            },
            ScrambleSoftQueue | ScrambleSoftTemporal => Self {
                vary_seed: true,
                ..queue(CLOSED_SOFT_QUEUE_PTX, which == ScrambleSoftTemporal)
            },
            ScrambleGlassQueue | ScrambleGlassTemporal => Self {
                vary_seed: true,
                ..queue(CLOSED_GLASS_QUEUE_PTX, which == ScrambleGlassTemporal)
            },
            ScrambleAllQueue | ScrambleAllTemporal => Self {
                vary_seed: true,
                ..queue(CLOSED_ALL_QUEUE_PTX, which == ScrambleAllTemporal)
            },
        }
    }

    pub fn for_job(job: &Job) -> anyhow::Result<Self> {
        let mut kernel = Self::select(job.experiment);
        if job.diagnostic != Diagnostic::Beauty {
            // Diagnostics do not allocate continuation or history resources.
            if matches!(
                job.experiment,
                Experiment::Compact | Experiment::Caustic | Experiment::Irradiance
            ) {
                kernel = path(PTX);
            }
            kernel.temporal = false;
            kernel.compact = false;
        }
        kernel.temporal &= job.at.is_none();
        anyhow::ensure!(
            !kernel.source.is_empty(),
            "Experiment {:?} requires the research build. Run scripts/setup-rg-native.ps1 -Research or rebuild with --features research.",
            job.experiment
        );
        Ok(kernel)
    }
}

pub(super) fn exposure_seed(seed: u32, index: u32, vary: bool) -> u32 {
    if vary {
        seed ^ index.wrapping_mul(0x9e37_79b9)
    } else {
        seed
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;
    #[test]
    fn frame_scrambles_depend_only_on_absolute_index() {
        let values: HashSet<_> = (0..28800).map(|i| exposure_seed(235, i, true)).collect();
        assert_eq!(values.len(), 28800);
        for i in [51, 120, 27, 38, 0, 51] {
            assert_eq!(exposure_seed(235, i, false), 235);
            assert!(values.contains(&exposure_seed(235, i, true)));
        }
        assert_eq!(exposure_seed(235, 0, true), 235);
    }
    #[test]
    fn embedded_programs_are_unique_and_available() {
        let mut names = HashSet::new();
        for (name, code) in PROGRAMS {
            assert!(names.insert(name) && !code.is_empty());
        }
        for which in [
            Experiment::Default,
            Experiment::Fixed,
            Experiment::NoDenoise,
            Experiment::Irradiance,
            Experiment::Temporal,
            Experiment::ClosedQueue,
        ] {
            assert!(!Kernel::select(which).source.is_empty(), "{which:?}");
        }
        assert!(!FLOW_PTX.is_empty() && !SPATIAL_PTX.is_empty());
        assert_eq!(
            !Kernel::select(Experiment::Panels).source.is_empty(),
            RESEARCH
        );
    }
    #[test]
    fn strategy_pairs_use_exactly_the_same_code() {
        use Experiment::*;
        for (independent, filtered) in [
            (ClosedQueue, ClosedTemporal),
            (ClosedSoftFineQueue, ClosedSoftFineTemporal),
            (FootprintQueue, FootprintTemporal),
            (PackedLightQueue, PackedLightTemporal),
            (HalfQueue, HalfTemporal),
            (HalfPackedQueue, HalfPackedTemporal),
            (HalfFineQueue, HalfFineTemporal),
            (WarpedQueue, WarpedTemporal),
            (HalfWarpQueue, HalfWarpTemporal),
            (BrightWarpQueue, BrightWarpTemporal),
            (AngularQueue, AngularTemporal),
            (BrightAngularQueue, BrightAngularTemporal),
            (NearQueue, NearTemporal),
            (NearHalfQueue, NearHalfTemporal),
            (NearWarpQueue, NearWarpTemporal),
            (NearAngleQueue, NearAngleTemporal),
            (SoftFilterQueue, SoftFilterTemporal),
            (LightFilterQueue, LightFilterTemporal),
            (PanelGlassQueue, PanelGlassTemporal),
            (PanelAllQueue, PanelAllTemporal),
            (PanelSoftQueue, PanelSoftTemporal),
            (WeightedQueue, WeightedTemporal),
            (ScrambleQueue, ScrambleTemporal),
        ] {
            let a = Kernel::select(independent);
            let b = Kernel::select(filtered);
            assert!(a.compact && b.compact && !a.temporal && b.temporal);
            assert_eq!(a.source.is_empty(), b.source.is_empty());
            if !RESEARCH && a.source.is_empty() {
                continue;
            }
            assert!(!a.source.is_empty());
            assert_eq!(a.source.as_ptr(), b.source.as_ptr());
            assert_eq!(a.vary_seed, b.vary_seed);
        }
        let control = Kernel::select(ClosedQueue);
        for e in [SeparateQueue, ScrambleQueue, ScrambleTemporal] {
            let k = Kernel::select(e);
            assert_eq!(control.source.as_ptr(), k.source.as_ptr());
            assert_eq!(k.vary_seed, e != SeparateQueue);
        }
    }
}
