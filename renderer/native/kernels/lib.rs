//! Embedded, optimized OptiX programs in the order used by the build digest.
include!(concat!(env!("OUT_DIR"), "/kernels.rs"));
