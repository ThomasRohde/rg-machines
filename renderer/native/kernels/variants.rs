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
    (
        "footprint-mid",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT",
    ),
    (
        "footprint-facing",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING",
    ),
    (
        "footprint-blend",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,BLEND",
    ),
    (
        "footprint-shadow",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,SHADOW",
    ),
    (
        "footprint-glass-floor",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,EDGE_FLOOR",
    ),
    (
        "footprint-full-edge",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,METAL_EDGE",
    ),
    (
        "footprint-short",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,SHORT_PROBE",
    ),
    (
        "footprint-secondary",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,SELECTION",
    ),
    (
        "footprint-depth",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,DEEP",
    ),
    (
        "footprint-mid-fine",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FINE,PORE_SLOPE",
    ),
    (
        "footprint-facing-fine",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,FINE,PORE_SLOPE",
    ),
    (
        "footprint-facing-shared",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,FINE,PORE_SLOPE,SELECTION",
    ),
    (
        "footprint-blend-fine",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,BLEND,FINE,PORE_SLOPE",
    ),
    (
        "footprint-blend-edge",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,BLEND,METAL_EDGE,FINE,PORE_SLOPE,EDGE_FLOOR",
    ),
    (
        "footprint-facing-short",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,SHORT_PROBE",
    ),
    (
        "footprint-facing-deep",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP",
    ),
    (
        "footprint-facing-spare",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,SELECTION",
    ),
    (
        "footprint-facing-single",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,SELECTION,SELECT_PRIMARY",
    ),
    (
        "footprint-facing-sparse",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,SPARSE",
    ),
    (
        "footprint-blend-sparse",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,BLEND,SPARSE",
    ),
    (
        "footprint-facing-thrift-sparse",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,SELECTION,SHORT_PROBE,SPARSE",
    ),
    (
        "footprint-blend-thrift-sparse",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,BLEND,SELECTION,SHORT_PROBE,SPARSE",
    ),
    (
        "footprint-facing-rich-sparse",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,SELECTION,SHORT_PROBE,SPARSE,FINE,PORE_SLOPE,RELIEF",
    ),
    (
        "footprint-hinted",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,HINT",
    ),
    (
        "footprint-regroup",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,REGROUP",
    ),
    (
        "footprint-facing-edge",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,METAL_EDGE",
    ),
    (
        "footprint-facing-floor",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,EDGE_FLOOR",
    ),
    (
        "footprint-facing-exact",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,OPTICAL_FLOOR",
    ),
    (
        "footprint-facing-lacquer",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,FINE,PORE_SLOPE,METAL_EDGE",
    ),
    (
        "footprint-facing-hard",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,FINE,PORE_SLOPE,METAL_EDGE,OPTICAL_FLOOR",
    ),
    (
        "footprint-facing-direct",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,SELECTION,SELECT_CAMERA",
    ),
    (
        "footprint-facing-linear",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,LINEAR_RR",
    ),
    (
        "footprint-facing-root",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,FIRST_RR",
    ),
    (
        "footprint-facing-refined",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,FINE,PORE_SLOPE,METAL_EDGE,RELIEF",
    ),
    (
        "footprint-depth-linear",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,LINEAR_RR",
    ),
    (
        "footprint-depth-spare",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,SELECTION",
    ),
    (
        "footprint-depth-single",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,SELECTION,SELECT_PRIMARY",
    ),
    (
        "footprint-depth-edge",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,METAL_EDGE,EDGE_FLOOR",
    ),
    (
        "footprint-depth-hard",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,METAL_EDGE,OPTICAL_FLOOR",
    ),
    (
        "footprint-depth-sparse",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,SPARSE",
    ),
    (
        "footprint-depth-edge-sparse",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,METAL_EDGE,EDGE_FLOOR,SPARSE",
    ),
    (
        "footprint-depth-spare-sparse",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,SELECTION,SPARSE",
    ),
    (
        "footprint-depth-rich-sparse",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,SELECTION,SPARSE,FINE,PORE_SLOPE,RELIEF",
    ),
    (
        "footprint-depth-single-sparse",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,SELECTION,SELECT_PRIMARY,SPARSE",
    ),
    (
        "footprint-depth-root-sparse",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,FIRST_RR,SPARSE",
    ),
    (
        "footprint-depth-thin-sparse",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,FOOTPRINT,FACING,DEEP,THIN_FILTER,SPARSE",
    ),
    (
        "footprint-depth-rich",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,FINE,PORE_SLOPE,METAL_EDGE,RELIEF",
    ),
    // Reserve both connections at mixed edges and polished surfaces.
    (
        "footprint-depth-hard-sparse",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,METAL_EDGE,OPTICAL_FLOOR,SPARSE",
    ),
    (
        "footprint-depth-one",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,METAL_EDGE,OPTICAL_FLOOR,SELECTION,SELECT_PRIMARY",
    ),
    (
        "footprint-matte",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,METAL_EDGE,OPTICAL_FLOOR,SELECTION,SELECT_PRIMARY,PROTECT",
    ),
    (
        "footprint-matte-sparse",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,METAL_EDGE,OPTICAL_FLOOR,SELECTION,SELECT_PRIMARY,PROTECT,SPARSE",
    ),
    (
        "footprint-matte-camera",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,METAL_EDGE,OPTICAL_FLOOR,SELECTION,SELECT_CAMERA,PROTECT",
    ),
    (
        "footprint-matte-indirect",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,METAL_EDGE,OPTICAL_FLOOR,SELECTION,PROTECT",
    ),
    (
        "footprint-matte-rare",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,METAL_EDGE,OPTICAL_FLOOR,SELECTION,SELECT_PRIMARY,PROTECT,DOMINANT",
    ),
    (
        "footprint-matte-glass",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,METAL_EDGE,OPTICAL_FLOOR,SELECTION,SELECT_PRIMARY,PROTECT_HARD",
    ),
    (
        "footprint-matte-linear",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,METAL_EDGE,OPTICAL_FLOOR,SELECTION,SELECT_PRIMARY,PROTECT,LINEAR_RR",
    ),
    (
        "footprint-matte-coated",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,FINE,PORE_SLOPE,METAL_EDGE,OPTICAL_FLOOR,SELECTION,SELECT_PRIMARY,PROTECT,DEEP",
    ),
    (
        "footprint-matte-rich",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,FINE,PORE_SLOPE,METAL_EDGE,OPTICAL_FLOOR,SELECTION,SELECT_PRIMARY,PROTECT,DEEP,RELIEF",
    ),
    (
        "footprint-matte-fine",
        "CONNECT_ALL,PANEL_GLASS,NEAR,PANELS,HALF_LIGHT,MID_FILTER,FOOTPRINT,FACING,DEEP,METAL_EDGE,OPTICAL_FLOOR,FINE,PORE_SLOPE",
    ),
];
