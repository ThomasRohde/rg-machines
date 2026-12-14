//! The extra paired launches share the same sampler and temporal policy.
//! This catalog is also included in the OptiX-free host build so input
//! validation and dispatch accept exactly the programs compiled for research.
//! Each entry generates "<name>-queue" and "<name>-temporal". The CUDA
//! defines below extend CLOSED, PRIORITY and COMPACT.
pub const QUEUES: &[(&str, &str)] = &[
    ("weighted", "SELECTION"),
    ("weighted-primary", "SELECTION,SELECT_PRIMARY"),
    ("weighted-soft", "SELECTION,CONNECT,MILD"),
    (
        "weighted-soft-primary",
        "SELECTION,CONNECT,MILD,SELECT_PRIMARY",
    ),
    ("weighted-glass", "SELECTION,CONNECT"),
    ("weighted-glass-primary", "SELECTION,CONNECT,SELECT_PRIMARY"),
    ("weighted-fine", "SELECTION,FINE"),
    ("weighted-fine-primary", "SELECTION,FINE,SELECT_PRIMARY"),
    ("footprint", "FOOTPRINT"),
    ("footprint-sparse", "FOOTPRINT,SPARSE"),
    ("footprint-fine", "FINE,FOOTPRINT"),
    ("footprint-soft", "CONNECT,MILD,FOOTPRINT"),
    ("relief", "FINE,RELIEF"),
    ("packed-light", "PACKED"),
    ("half", "HALF_LIGHT"),
    ("half-packed", "HALF_LIGHT,PACKED"),
    ("half-fine", "HALF_LIGHT,FINE"),
    ("warped", "PANELS"),
    ("half-warp", "HALF_LIGHT,PANELS"),
    ("bright-warp", "BRIGHT_SUN,PANELS"),
    ("angular", "HALF_LIGHT,SPHERICAL"),
    ("bright-angular", "BRIGHT_SUN,SPHERICAL"),
    ("near", "NEAR"),
    ("near-half", "NEAR,HALF_LIGHT"),
    ("near-warp", "NEAR,PANELS,HALF_LIGHT"),
    ("near-angle", "NEAR,SPHERICAL,HALF_LIGHT"),
    ("soft-filter", "GLASS_FILTER,MILD"),
    ("light-filter", "GLASS_FILTER,SLIGHT"),
    ("panel-glass", "CONNECT,PANEL_GLASS"),
    ("panel-all", "CONNECT_ALL,PANEL_GLASS"),
    ("panel-soft", "CONNECT,MILD,PANEL_GLASS"),
];
