//! Plan the geometry buffers before allocating any device storage. A hit
//! reports the primitive in mesh-local order. A GAS therefore needs just
//! positions and ordered indices, while the shader also needs UVs, normals
//! and finish codes. This distinction matters for painted dominoes.
use super::Mesh;
use std::collections::{HashMap, HashSet};
use std::hash::{Hash, Hasher};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Slots {
    pub vertices: usize,
    pub triangles: usize,
    pub shape: usize,
}

pub struct Layout {
    pub instances: Vec<Slots>,
    pub meshes: usize,
}

// Compare only the bytes read by the OptiX triangle builder. In particular,
// preserve signed zero and order. The hash is just an index for full equality.
struct Shape<'a>(&'a Mesh);
impl Hash for Shape<'_> {
    fn hash<H: Hasher>(&self, state: &mut H) {
        self.0.vertices.len().hash(state);
        self.0.triangles.len().hash(state);
        for v in &self.0.vertices {
            state.write(bytemuck::bytes_of(&v.position));
        }
        for t in &self.0.triangles {
            state.write(bytemuck::bytes_of(&t.corners));
        }
    }
}
impl PartialEq for Shape<'_> {
    fn eq(&self, other: &Self) -> bool {
        let (a, b) = (self.0, other.0);
        a.vertices.len() == b.vertices.len()
            && a.triangles.len() == b.triangles.len()
            && a.vertices
                .iter()
                .zip(&b.vertices)
                .all(|(x, y)| bytemuck::bytes_of(&x.position) == bytemuck::bytes_of(&y.position))
            && a.triangles
                .iter()
                .zip(&b.triangles)
                .all(|(x, y)| x.corners == y.corners)
    }
}
impl Eq for Shape<'_> {}

/// If the stream length occurs only once, skip hashing its contents. This
/// keeps the large workshop and grouped static geometry off the slow path.
struct SlotsByValue<T> {
    index: HashMap<T, usize>,
    next: usize,
}
impl<T: Eq + Hash> SlotsByValue<T> {
    fn new() -> Self {
        Self {
            index: HashMap::new(),
            next: 0,
        }
    }
    fn slot(&mut self, value: T, unique: bool) -> usize {
        let index = if unique {
            self.next
        } else {
            *self.index.entry(value).or_insert(self.next)
        };
        if index == self.next {
            self.next += 1;
        }
        index
    }
}

impl Layout {
    pub fn plan(input: &[Mesh], share: bool) -> Self {
        let mut v_len = HashMap::<usize, usize>::new();
        let mut t_len = HashMap::<usize, usize>::new();
        for m in input {
            *v_len.entry(m.vertices.len()).or_default() += 1;
            *t_len.entry(m.triangles.len()).or_default() += 1;
        }
        let mut vertices = SlotsByValue::<&[u8]>::new();
        let mut triangles = SlotsByValue::<&[u8]>::new();
        let mut shapes = SlotsByValue::new();
        let mut meshes = HashSet::new();
        let mut instances = Vec::with_capacity(input.len());
        for m in input {
            let v_unique = !share || v_len[&m.vertices.len()] == 1;
            let t_unique = !share || t_len[&m.triangles.len()] == 1;
            let v = vertices.slot(bytemuck::cast_slice(&m.vertices), v_unique);
            let t = triangles.slot(bytemuck::cast_slice(&m.triangles), t_unique);
            let shape = shapes.slot(Shape(m), v_unique || t_unique);
            meshes.insert((v, t));
            instances.push(Slots {
                vertices: v,
                triangles: t,
                shape,
            });
        }
        Self {
            instances,
            meshes: meshes.len(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::geometry::{Triangle, Vertex};
    use glam::{Vec2, Vec3};

    fn patch() -> Mesh {
        Mesh {
            vertices: [Vec3::ZERO, Vec3::X, Vec3::Y]
                .map(|position| Vertex {
                    position,
                    normal: Vec3::Z,
                    uv: Vec2::ZERO,
                })
                .to_vec(),
            triangles: vec![Triangle {
                corners: [0, 1, 2],
                surface: 6,
            }],
            ..Mesh::default()
        }
    }

    #[test]
    fn only_geometric_attributes_affect_shape_sharing() {
        let mut input: [Mesh; 8] = std::array::from_fn(|_| patch());
        input[1].vertices[0].position.x = 0.00001;
        input[2].vertices[2].uv.x = 0.5;
        input[3].triangles[0].surface += 256;
        input[4].triangles[0].corners.swap(1, 2);
        input[5].mask = 7;
        input[5].binding = Some(3);
        input[6].vertices[2].normal = Vec3::X;
        input[7].vertices[2].position.z = -0.0;
        let shared = Layout::plan(&input, true);
        let got: Vec<_> = shared
            .instances
            .iter()
            .map(|s| (s.vertices, s.triangles, s.shape))
            .collect();
        assert_eq!(
            got,
            [
                (0, 0, 0),
                (1, 0, 1),
                (2, 0, 0),
                (0, 1, 0),
                (0, 2, 2),
                (0, 0, 0),
                (3, 0, 0),
                (4, 0, 3),
            ]
        );
        assert_eq!(shared.meshes, 7);
        let isolated = Layout::plan(&input, false);
        assert!(isolated.instances.iter().enumerate().all(|(i, s)| (
            s.vertices,
            s.triangles,
            s.shape
        ) == (i, i, i)));
        assert_eq!(isolated.meshes, 8);
    }

    #[test]
    fn skipping_unique_lengths_preserves_contiguous_slots() {
        let mut input: [Mesh; 5] = std::array::from_fn(|_| patch());
        input[0].vertices.pop();
        input[0].triangles.clear();
        let vertex = input[2].vertices[0];
        let face = input[3].triangles[0];
        input[2].vertices.push(vertex);
        input[3].triangles.push(face);
        let layout = Layout::plan(&input, true);
        let got: Vec<_> = layout
            .instances
            .iter()
            .map(|s| (s.vertices, s.triangles, s.shape))
            .collect();
        assert_eq!(got, [(0, 0, 0), (1, 1, 1), (2, 1, 2), (1, 2, 3), (1, 1, 1)]);
    }
}
