//! Match Python's integer and UTF-8 string seeds, MT19937 stream, 53-bit
//! uniform values and rejection sampling. Only for asset placement and UVs.
//! Ray samples use a separate stateless sequence.
use sha2::{Digest, Sha512};
const N: usize = 624;
pub struct Variation {
    state: [u32; N],
    at: usize,
}
impl Variation {
    pub fn from_seed(seed: u32) -> Self {
        Self::initialize(&[seed])
    }
    pub fn body(seed: u32, key: &str) -> Self {
        let mut bytes = format!("{seed}:{key}").into_bytes();
        bytes.extend(Sha512::digest(&bytes));
        let words: Vec<_> = bytes
            .rchunks(4)
            .map(|c| c.iter().fold(0u32, |w, &b| (w << 8) | b as u32))
            .collect();
        Self::initialize(&words)
    }
    fn initialize(words: &[u32]) -> Self {
        let mut s = [0u32; N];
        s[0] = 19650218;
        for i in 1..N {
            let x = s[i - 1];
            s[i] = (x ^ (x >> 30))
                .wrapping_mul(1812433253)
                .wrapping_add(i as u32);
        }
        let mut i = 1;
        for j in 0..N.max(words.len()) {
            let k = j % words.len();
            let x = s[i - 1];
            s[i] = (s[i] ^ (x ^ (x >> 30)).wrapping_mul(1664525))
                .wrapping_add(words[k])
                .wrapping_add(k as u32);
            i += 1;
            if i >= N {
                s[0] = s[N - 1];
                i = 1;
            }
        }
        for _ in 1..N {
            let x = s[i - 1];
            s[i] = (s[i] ^ (x ^ (x >> 30)).wrapping_mul(1566083941)).wrapping_sub(i as u32);
            i += 1;
            if i >= N {
                s[0] = s[N - 1];
                i = 1;
            }
        }
        s[0] = 0x80000000;
        Self { state: s, at: N }
    }
    fn word(&mut self) -> u32 {
        if self.at == N {
            let s = &mut self.state;
            for i in 0..N {
                let x = (s[i] & 0x80000000) | (s[(i + 1) % N] & 0x7fffffff);
                s[i] = s[(i + 397) % N] ^ (x >> 1) ^ if x & 1 != 0 { 0x9908b0df } else { 0 };
            }
            self.at = 0;
        }
        let mut y = self.state[self.at];
        self.at += 1;
        y ^= y >> 11;
        y ^= (y << 7) & 0x9d2c5680;
        y ^= (y << 15) & 0xefc60000;
        y ^ (y >> 18)
    }
    pub fn uniform(&mut self) -> f64 {
        let a = (self.word() >> 5) as u64;
        let b = (self.word() >> 6) as u64;
        ((a << 26) | b) as f64 / 9007199254740992.0
    }
    pub fn range(&mut self, lo: f32, hi: f32) -> f32 {
        (lo as f64 + (hi as f64 - lo as f64) * self.uniform()) as f32
    }
    pub fn choose<T: Copy>(&mut self, values: &[T]) -> T {
        let shift = (values.len() as u32).leading_zeros();
        loop {
            let i = (self.word() >> shift) as usize;
            if i < values.len() {
                return values[i];
            }
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn python_seed_parity() {
        let mut v = Variation::from_seed(41);
        assert_eq!(v.uniform(), 0.38102068999577143);
        assert_eq!(v.uniform(), 0.23071918631047517);
        let mut v = Variation::body(41, "chute:base");
        for x in [
            0.6308813168235012,
            0.9172020182140805,
            0.6243617479408105,
            0.786514624732631,
        ] {
            assert_eq!(v.uniform(), x);
        }
        assert_eq!(v.choose(&[0, 1, 2, 3, 4]), 4);
    }
}
