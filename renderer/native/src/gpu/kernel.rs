//! Select a single precompiled transport program and the matching launch
//! strategy. Group modes sharing PTX so a temporal experiment cannot drift
//! to another material model by accident. The match is exhaustive.
use super::pipeline::*;
use crate::scene::{Denoising, Diagnostic, Experiment, HistoryMask, Job, Mode};

#[derive(Clone, Copy, Default)]
pub(super) struct Kernel {
    pub source: &'static [u8],
    pub compact: bool,
    pub temporal: bool,
    pub mask: crate::scene::HistoryMask,
    pub vary_seed: bool,
    pub solar: u32,
    pub focused: bool,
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
    fn select(which: Experiment, mode: Mode) -> Self {
        use Experiment::*;
        match which {
            Default | Independent | Uniform | Fixed | Serial | Rebuild | NoDenoise => {
                let (program, temporal, solar, mask) = match mode {
                    Mode::Cinematic => (CINEMATIC_PTX, true, 65536, HistoryMask::Glass),
                    Mode::Production => (PRODUCTION_PTX, true, 16384, HistoryMask::Glass),
                };
                Self {
                    mask,
                    focused: cfg!(feature = "focused-light"),
                    solar: if which.adaptive() == 1 { solar } else { 0 },
                    ..queue(
                        program,
                        temporal && matches!(which, Default | Rebuild | Serial),
                    )
                }
            }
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
            Research(program) => {
                let stem = format!("{}_queue", program.name().replace('-', "_"));
                let code = PROGRAMS
                    .iter()
                    .find(|(name, _)| *name == stem)
                    .map_or(&[] as &[u8], |p| p.1);
                let solar = match which.schedule() {
                    crate::scene::Schedule::Solar(n) => n,
                    _ => 0,
                };
                Self {
                    solar,
                    mask: program.mask,
                    ..queue(code, program.temporal)
                }
            }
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
        let mut kernel = Self::select(job.experiment, job.mode);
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
            kernel.solar = 0;
        }
        kernel.temporal &= job.at.is_none() && job.denoiser != Denoising::Off;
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
    fn one_transport_per_mode_including_recovery_and_sampling_controls() {
        use Experiment::*;
        for (mode, name, uses_history, solar, mask) in [
            (
                Mode::Cinematic,
                CINEMATIC_PROGRAM,
                true,
                65536,
                HistoryMask::Glass,
            ),
            (
                Mode::Production,
                PRODUCTION_PROGRAM,
                true,
                16384,
                HistoryMask::Glass,
            ),
        ] {
            let code = PROGRAMS.iter().find(|k| k.0 == name).unwrap().1;
            assert!(!code.is_empty());
            for experiment in [
                Default,
                Independent,
                Uniform,
                Fixed,
                Serial,
                Rebuild,
                NoDenoise,
            ] {
                let k = Kernel::select(experiment, mode);
                assert!(k.compact && !k.vary_seed);
                assert_eq!(k.focused, cfg!(feature = "focused-light"));
                assert_eq!(k.focused, name.starts_with("focused_"));
                assert_eq!(
                    k.temporal,
                    uses_history && matches!(experiment, Default | Serial | Rebuild)
                );
                assert_eq!(k.mask, mask);
                assert_eq!(
                    k.solar,
                    if matches!(experiment, Fixed | Uniform) {
                        0
                    } else {
                        solar
                    }
                );
                assert_eq!(k.source.as_ptr(), code.as_ptr());
            }
        }
        assert_eq!(Fixed.adaptive(), 0);
        assert_eq!(Uniform.adaptive(), 2);
        assert_eq!(Default.adaptive(), 1);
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
            assert!(
                !Kernel::select(which, Mode::Cinematic).source.is_empty(),
                "{which:?}"
            );
        }
        assert!(!FLOW_PTX.is_empty() && !SPATIAL_PTX.is_empty() && !SOLAR_PTX.is_empty());
        assert_eq!(
            !Kernel::select(Experiment::Panels, Mode::Cinematic)
                .source
                .is_empty(),
            RESEARCH
        );
    }
    #[test]
    fn strategy_pairs_use_exactly_the_same_code() {
        use Experiment::*;
        let mut pairs = vec![
            (ClosedQueue, ClosedTemporal),
            (ClosedSoftFineQueue, ClosedSoftFineTemporal),
            (ScrambleQueue, ScrambleTemporal),
        ];
        for (name, _) in crate::scene::variants::QUEUES {
            let variant = |mode| {
                Research(crate::scene::QueueProgram::try_from(format!("{name}-{mode}")).unwrap())
            };
            pairs.push((variant("queue"), variant("temporal")));
        }
        for (independent, filtered) in pairs {
            let a = Kernel::select(independent, Mode::Cinematic);
            let b = Kernel::select(filtered, Mode::Cinematic);
            assert!(a.compact && b.compact && !a.temporal && b.temporal);
            assert_eq!(a.source.is_empty(), b.source.is_empty());
            if !RESEARCH && a.source.is_empty() {
                continue;
            }
            assert!(!a.source.is_empty());
            assert_eq!(a.source.as_ptr(), b.source.as_ptr());
            assert_eq!(a.vary_seed, b.vary_seed);
        }
        let control = Kernel::select(ClosedQueue, Mode::Cinematic);
        for e in [SeparateQueue, ScrambleQueue, ScrambleTemporal] {
            let k = Kernel::select(e, Mode::Cinematic);
            assert_eq!(control.source.as_ptr(), k.source.as_ptr());
            assert_eq!(k.vary_seed, e != SeparateQueue);
        }
    }
}
