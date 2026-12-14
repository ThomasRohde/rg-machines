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
    ("coat-only", "WIDEN,COAT_ONLY"),
    ("coat-soft", "WIDEN,THIN_FILTER"),
    ("panel-thin", "CONNECT_ALL,PANEL_GLASS,THIN_FILTER"),
    ("panel-mid", "CONNECT_ALL,PANEL_GLASS,MID_FILTER"),
    ("film-uniform", "CONNECT_ALL,PANEL_GLASS,HALF_LIGHT"),
    ("film-packed", "CONNECT_ALL,PANEL_GLASS,PACKED,HALF_LIGHT"),
    ("film-near", "CONNECT_ALL,PANEL_GLASS,NEAR,HALF_LIGHT"),
    ("film-wide", "CONNECT_ALL,PANEL_GLASS,PANELS,HALF_LIGHT"),
    (
        "film-warp",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT",
    ),
    (
        "film-angle",
        "CONNECT_ALL,PANEL_GLASS,NEAR,SPHERICAL,HALF_LIGHT",
    ),
    ("film-sun", "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,BRIGHT_SUN"),
    (
        "film-solar",
        "CONNECT_ALL,PANEL_GLASS,NEAR,SPHERICAL,BRIGHT_SUN",
    ),
    (
        "film-thin",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,THIN_FILTER",
    ),
    (
        "film-mid",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER",
    ),
    (
        "film-grain",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,FINE",
    ),
    (
        "film-slope",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,FINE,PORE_SLOPE",
    ),
    (
        "film-polish",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,FINE,PORE_SLOPE,POLISH_SLOPE",
    ),
    (
        "film-relief",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,FINE,RELIEF",
    ),
    (
        "film-relief-slope",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,FINE,PORE_SLOPE,RELIEF",
    ),
    (
        "footprint-film",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,FOOTPRINT",
    ),
    (
        "footprint-film-sparse",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,FOOTPRINT,SPARSE",
    ),
    (
        "film-camera",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,SELECTION,SELECT_CAMERA",
    ),
    (
        "film-shadow",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,SELECTION,SELECT_PRIMARY",
    ),
    (
        "film-cut",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,FIRST_RR",
    ),
    (
        "film-short",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,SELECTION,SELECT_PRIMARY,FIRST_RR",
    ),
    (
        "film-quick",
        "CONNECT_ALL,PANEL_GLASS,NEAR,HALF_LIGHT,SELECTION,SELECT_PRIMARY",
    ),
    (
        "film-rich",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,SELECTION,SELECT_PRIMARY,FINE,PORE_SLOPE",
    ),
    (
        "film-slim",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,SELECTION,SELECT_PRIMARY,FINE,PORE_SLOPE,RELIEF,FIRST_RR",
    ),
];
