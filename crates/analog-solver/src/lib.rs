use core::f64::consts::PI;

const MAX_NODES: usize = 128;
const VT: f64 = 0.02585; // Thermal voltage kT/q at 300K
const GMIN: f64 = 1e-11;

/// Component kinds passed from JS into WASM flat buffers.
/// 0 = Resistor (val = ohms)
/// 1 = Capacitor (val = farads)
/// 2 = Diode/LED (val = target Vf @ 10mA, extra = Zener Vz or 0.0)
/// 3 = Battery (val = volts)
/// 4 = NPN BJT (val = betaF)
/// 5 = PNP BJT (val = betaF)
pub const KIND_RESISTOR: i32 = 0;
pub const KIND_CAPACITOR: i32 = 1;
pub const KIND_DIODE: i32 = 2;
pub const KIND_BATTERY: i32 = 3;
pub const KIND_NPN: i32 = 4;
pub const KIND_PNP: i32 = 5;
pub const KIND_TRANSFORMER: i32 = 6;

#[no_mangle]
pub extern "C" fn alloc_f64(len: usize) -> *mut f64 {
    let mut v = vec![0.0f64; len];
    let ptr = v.as_mut_ptr();
    core::mem::forget(v);
    ptr
}

#[no_mangle]
pub extern "C" fn alloc_i32(len: usize) -> *mut i32 {
    let mut v = vec![0i32; len];
    let ptr = v.as_mut_ptr();
    core::mem::forget(v);
    ptr
}

#[no_mangle]
pub extern "C" fn alloc_u8(len: usize) -> *mut u8 {
    let mut v = vec![0u8; len];
    let ptr = v.as_mut_ptr();
    core::mem::forget(v);
    ptr
}

/// SPICE-style pnjlim voltage step limiting for exponential junctions.
#[inline]
fn pnjlim(v_new: f64, v_old: f64, vt: f64, v_crit: f64) -> (f64, bool) {
    if v_new > v_crit && (v_new - v_old).abs() > 2.0 * vt {
        if v_old > 0.0 {
            let arg = 1.0 + (v_new - v_old) / vt;
            if arg > 0.0 {
                (v_old + vt * arg.ln(), true)
            } else {
                (v_crit, true)
            }
        } else {
            (vt * (v_new / vt).ln(), true)
        }
    } else {
        (v_new, false)
    }
}

#[inline]
fn vcrit_for(vt: f64, is_sat: f64) -> f64 {
    vt * (vt / (1.4142135623730951 * is_sat.max(1e-30))).ln()
}

/// Compute Shockley saturation current I_S so I(Vf) = 10 mA at n = 1.5.
#[inline]
fn is_from_vf(vf: f64) -> f64 {
    let n_vt = 1.5 * VT;
    let exp_term = (vf / n_vt).min(80.0).exp();
    0.01 / (exp_term - 1.0).max(1.0)
}

#[inline]
fn eval_shockley(vd: f64, is_sat: f64, n_ideality: f64) -> (f64, f64) {
    let n_vt = n_ideality * VT;
    // Linearize smoothly above ~10 A so high-Vf LEDs (2V-3.4V) never hit an artificial current ceiling
    let max_arg = (10.0 / is_sat.max(1e-30)).ln().clamp(35.0, 200.0);
    let arg = vd / n_vt;
    if arg > max_arg {
        let e = max_arg.exp();
        let gd = (is_sat / n_vt) * e + GMIN;
        let id = is_sat * (e - 1.0) + gd * (vd - max_arg * n_vt);
        (id, gd)
    } else if arg < -80.0 {
        let gd = GMIN;
        let id = -is_sat + gd * vd;
        (id, gd)
    } else {
        let e = arg.exp();
        let id = is_sat * (e - 1.0);
        let gd = (is_sat / n_vt) * e + GMIN;
        (id, gd)
    }
}

#[inline]
fn eval_waveform(kind: i32, phase: f64, duty_pct: f64, sample_idx: usize) -> f64 {
    let p = phase.rem_euclid(1.0);
    match kind {
        0 => (p * PI * 2.0).sin(),                                       // SINE
        1 => if p < duty_pct / 100.0 { 1.0 } else { -1.0 },              // SQUARE
        2 => if p < 0.5 { -1.0 + 4.0 * p } else { 3.0 - 4.0 * p },       // TRIANGLE
        3 => 2.0 * p - 1.0,                                              // SAWTOOTH
        4 => {                                                           // PULSE
            let pw = (duty_pct / 200.0).clamp(0.06, 0.45);
            if p < pw { 1.0 } else { -1.0 }
        }
        _ => {
            let idx = sample_idx as f64;
            (idx * 12.9898).sin() * 0.6 + (idx * 78.233).cos() * 0.4
        }
    }
}

struct MnaWorkspace {
    n: usize,
    g: [f64; MAX_NODES * MAX_NODES],
    rhs: [f64; MAX_NODES],
    v: [f64; MAX_NODES],
    v_prev: [f64; MAX_NODES],
    v_newton: [f64; MAX_NODES],
    cap_i_prev: [f64; 128],
    junc_v1: [f64; 128],
    junc_v2: [f64; 128],
    xfmr_vp_dc: [f64; 32],
}

impl MnaWorkspace {
    fn new(n: usize) -> Self {
        Self {
            n: n.min(MAX_NODES),
            g: [0.0; MAX_NODES * MAX_NODES],
            rhs: [0.0; MAX_NODES],
            v: [0.0; MAX_NODES],
            v_prev: [0.0; MAX_NODES],
            v_newton: [0.0; MAX_NODES],
            cap_i_prev: [0.0; 128],
            junc_v1: [0.0; 128],
            junc_v2: [0.0; 128],
            xfmr_vp_dc: [0.0; 32],
        }
    }

    #[inline]
    fn clear_matrix(&mut self) {
        let n = self.n;
        for r in 0..n {
            self.rhs[r] = 0.0;
            let row = r * MAX_NODES;
            for c in 0..n {
                self.g[row + c] = 0.0;
            }
        }
    }

    #[inline]
    fn add_cond(&mut self, a: i32, b: i32, cond: f64) {
        if a == b {
            return;
        }
        let ia = if a >= 0 && (a as usize) < self.n { Some(a as usize) } else { None };
        let ib = if b >= 0 && (b as usize) < self.n { Some(b as usize) } else { None };
        if let Some(i) = ia {
            self.g[i * MAX_NODES + i] += cond;
        }
        if let Some(j) = ib {
            self.g[j * MAX_NODES + j] += cond;
        }
        if let (Some(i), Some(j)) = (ia, ib) {
            self.g[i * MAX_NODES + j] -= cond;
            self.g[j * MAX_NODES + i] -= cond;
        }
    }

    #[inline]
    fn add_curr(&mut self, from: i32, to: i32, amps: f64) {
        if from >= 0 && (from as usize) < self.n {
            self.rhs[from as usize] -= amps;
        }
        if to >= 0 && (to as usize) < self.n {
            self.rhs[to as usize] += amps;
        }
    }

    #[inline]
    fn add_norton(&mut self, pos: i32, neg: i32, volts: f64, r_int: f64) {
        if pos == neg || r_int <= 0.0 {
            return;
        }
        let cond = 1.0 / r_int;
        self.add_cond(pos, neg, cond);
        self.add_curr(neg, pos, volts * cond);
    }

    #[inline]
    fn node_v(&self, idx: i32, use_newton: bool) -> f64 {
        if idx >= 0 && (idx as usize) < self.n {
            if use_newton {
                self.v_newton[idx as usize]
            } else {
                self.v[idx as usize]
            }
        } else {
            0.0
        }
    }

    fn solve_linear(&mut self) -> bool {
        let n = self.n;
        if n == 0 {
            return true;
        }
        for i in 0..n {
            self.g[i * MAX_NODES + i] += GMIN;
        }

        for col in 0..n {
            let mut pivot = col;
            let mut max_abs = self.g[col * MAX_NODES + col].abs();
            for r in (col + 1)..n {
                let v = self.g[r * MAX_NODES + col].abs();
                if v > max_abs {
                    max_abs = v;
                    pivot = r;
                }
            }
            if max_abs < 1e-14 || !max_abs.is_finite() {
                return false;
            }
            if pivot != col {
                for j in col..n {
                    let a = col * MAX_NODES + j;
                    let b = pivot * MAX_NODES + j;
                    self.g.swap(a, b);
                }
                self.rhs.swap(col, pivot);
            }
            let div = self.g[col * MAX_NODES + col];
            for j in col..n {
                self.g[col * MAX_NODES + j] /= div;
            }
            self.rhs[col] /= div;

            for r in 0..n {
                if r == col {
                    continue;
                }
                let factor = self.g[r * MAX_NODES + col];
                if factor.abs() < 1e-16 {
                    continue;
                }
                for j in col..n {
                    self.g[r * MAX_NODES + j] -= factor * self.g[col * MAX_NODES + j];
                }
                self.rhs[r] -= factor * self.rhs[col];
            }
        }

        for i in 0..n {
            let val = self.rhs[i];
            if !val.is_finite() {
                return false;
            }
            self.v[i] = val;
        }
        true
    }
}

/// Stamp nonlinear diodes & BJTs using Newton-Raphson linearization around `ws.v_newton`.
#[allow(clippy::too_many_arguments)]
fn stamp_nonlinear_and_linear(
    ws: &mut MnaWorkspace,
    comp_count: usize,
    comp_kinds: &[i32],
    comp_a: &[i32],
    comp_b: &[i32],
    comp_c: &[i32],
    comp_val: &[f64],
    comp_extra: &[f64],
    src_count: usize,
    src_pos: &[i32],
    src_neg: &[i32],
    src_volts: &[f64],
    src_rint: &[f64],
    dt: f64,
    use_trap: bool,
    gmin_shunt: f64,
    use_pnjlim: bool,
) -> bool {
    let mut limited = false;
    ws.clear_matrix();
    if gmin_shunt > 0.0 {
        for i in 0..ws.n {
            ws.g[i * MAX_NODES + i] += gmin_shunt;
        }
    }

    for s in 0..src_count {
        ws.add_norton(src_pos[s], src_neg[s], src_volts[s], src_rint[s]);
    }

    let mut cap_slot = 0usize;
    let mut xfmr_slot = 0usize;
    for i in 0..comp_count {
        let kind = comp_kinds[i];
        let na = comp_a[i];
        let nb = comp_b[i];
        let nc = comp_c[i];
        let val = comp_val[i];
        let extra = comp_extra[i];

        match kind {
            KIND_RESISTOR => {
                if val > 0.0 {
                    ws.add_cond(na, nb, 1.0 / val);
                }
            }
            KIND_BATTERY => {
                ws.add_norton(na, nb, val, 0.5);
            }
            KIND_CAPACITOR => {
                if dt > 0.0 && na != nb && cap_slot < 128 {
                    let va_prev = if na >= 0 && (na as usize) < ws.n { ws.v_prev[na as usize] } else { 0.0 };
                    let vb_prev = if nb >= 0 && (nb as usize) < ws.n { ws.v_prev[nb as usize] } else { 0.0 };
                    let v_prev = va_prev - vb_prev;
                    if use_trap {
                        let g_eq = (2.0 * val) / dt;
                        let i_eq = g_eq * v_prev + ws.cap_i_prev[cap_slot];
                        ws.add_cond(na, nb, g_eq);
                        ws.add_curr(nb, na, i_eq);
                    } else {
                        let g_eq = val / dt;
                        let i_eq = g_eq * v_prev;
                        ws.add_cond(na, nb, g_eq);
                        ws.add_curr(nb, na, i_eq);
                    }
                }
                cap_slot += 1;
            }
            KIND_DIODE => {
                let va = ws.node_v(na, true);
                let vk = ws.node_v(nb, true);
                let vd_raw = va - vk;
                let is_sat = is_from_vf(val);
                let (vd, lim_f) = if use_pnjlim && i < 128 {
                    pnjlim(vd_raw, ws.junc_v1[i], 1.5 * VT, vcrit_for(1.5 * VT, is_sat))
                } else {
                    (vd_raw, false)
                };
                if i < 128 {
                    ws.junc_v1[i] = vd;
                }
                if lim_f {
                    limited = true;
                }
                let (mut id, mut gd) = eval_shockley(vd, is_sat, 1.5);
                // Zener reverse breakdown knee when extra > 0 (e.g. 5.1V)
                if extra > 0.0 {
                    let vz_raw = -vd_raw - extra + 0.72;
                    let is_z = is_from_vf(0.72);
                    let (vz_drive, lim_z) = if use_pnjlim && i < 128 {
                        pnjlim(vz_raw, ws.junc_v2[i], 1.5 * VT, vcrit_for(1.5 * VT, is_z))
                    } else {
                        (vz_raw, false)
                    };
                    if i < 128 {
                        ws.junc_v2[i] = vz_drive;
                    }
                    if lim_z {
                        limited = true;
                    }
                    let (iz, gz) = eval_shockley(vz_drive, is_z, 1.5);
                    id -= iz;
                    gd += gz;
                    let vd_eff = if lim_z { -(vz_drive + extra - 0.72) } else { vd };
                    let i_eq = id - gd * vd_eff;
                    ws.add_cond(na, nb, gd);
                    ws.add_curr(na, nb, i_eq);
                } else {
                    let i_eq = id - gd * vd;
                    ws.add_cond(na, nb, gd);
                    ws.add_curr(na, nb, i_eq);
                }
            }
            KIND_NPN | KIND_PNP => {
                // Pins: na = E, nb = B, nc = C
                let sign = if kind == KIND_NPN { 1.0 } else { -1.0 };
                let ve = ws.node_v(na, true);
                let vb = ws.node_v(nb, true);
                let vc = ws.node_v(nc, true);
                let vbe_raw = sign * (vb - ve);
                let vbc_raw = sign * (vb - vc);

                let beta_f = if val > 1.0 { val } else { 100.0 };
                let beta_r = 2.0;
                let is_bjt = 1e-14;
                let vcrit_bjt = vcrit_for(VT, is_bjt);

                let (vbe, lim_be) = if use_pnjlim && i < 128 {
                    pnjlim(vbe_raw, ws.junc_v1[i], VT, vcrit_bjt)
                } else {
                    (vbe_raw, false)
                };
                let (vbc, lim_bc) = if use_pnjlim && i < 128 {
                    pnjlim(vbc_raw, ws.junc_v2[i], VT, vcrit_bjt)
                } else {
                    (vbc_raw, false)
                };
                if i < 128 {
                    ws.junc_v1[i] = vbe;
                    ws.junc_v2[i] = vbc;
                }
                if lim_be || lim_bc {
                    limited = true;
                }

                let (if_curr, g_if) = eval_shockley(vbe, is_bjt, 1.0);
                let (ir_curr, g_ir) = eval_shockley(vbc, is_bjt, 1.0);

                // Base-Emitter diode
                let ibe = if_curr / beta_f;
                let gbe = g_if / beta_f;
                let ieq_be = ibe - gbe * vbe;

                // Base-Collector diode
                let ibc = ir_curr / beta_r;
                let gbc = g_ir / beta_r;
                let ieq_bc = ibc - gbc * vbc;

                if kind == KIND_NPN {
                    ws.add_cond(nb, na, gbe);
                    ws.add_curr(nb, na, ieq_be);
                    ws.add_cond(nb, nc, gbc);
                    ws.add_curr(nb, nc, ieq_bc);
                } else {
                    ws.add_cond(na, nb, gbe);
                    ws.add_curr(na, nb, ieq_be);
                    ws.add_cond(nc, nb, gbc);
                    ws.add_curr(nc, nb, ieq_bc);
                }

                // Transport current Ic - Ie = (if_curr - ir_curr) flowing C -> E (NPN) or E -> C (PNP)
                let i_trans = if_curr - ir_curr;
                let ieq_trans = i_trans - g_if * vbe + g_ir * vbc;
                if kind == KIND_NPN {
                    // Transconductance stamps into C (+) and E (-)
                    if nc >= 0 && (nc as usize) < ws.n {
                        let r = nc as usize * MAX_NODES;
                        if nb >= 0 && (nb as usize) < ws.n { ws.g[r + nb as usize] += g_if - g_ir; }
                        if na >= 0 && (na as usize) < ws.n { ws.g[r + na as usize] -= g_if; }
                        ws.g[r + nc as usize] += g_ir;
                    }
                    if na >= 0 && (na as usize) < ws.n {
                        let r = na as usize * MAX_NODES;
                        if nb >= 0 && (nb as usize) < ws.n { ws.g[r + nb as usize] -= g_if - g_ir; }
                        ws.g[r + na as usize] += g_if;
                        if nc >= 0 && (nc as usize) < ws.n { ws.g[r + nc as usize] -= g_ir; }
                    }
                    ws.add_curr(nc, na, ieq_trans);
                } else {
                    if na >= 0 && (na as usize) < ws.n {
                        let r = na as usize * MAX_NODES;
                        if nb >= 0 && (nb as usize) < ws.n { ws.g[r + nb as usize] -= g_if - g_ir; }
                        ws.g[r + na as usize] += g_if;
                        if nc >= 0 && (nc as usize) < ws.n { ws.g[r + nc as usize] -= g_ir; }
                    }
                    if nc >= 0 && (nc as usize) < ws.n {
                        let r = nc as usize * MAX_NODES;
                        if nb >= 0 && (nb as usize) < ws.n { ws.g[r + nb as usize] += g_if - g_ir; }
                        if na >= 0 && (na as usize) < ws.n { ws.g[r + na as usize] -= g_if; }
                        ws.g[r + nc as usize] += g_ir;
                    }
                    ws.add_curr(na, nc, ieq_trans);
                }
            }
            KIND_TRANSFORMER => {
                // na = P+, nb = P-, nc encodes (S+ + 1) | ((S- + 1) << 16), val = N2/N1
                let s_pos = (nc & 0xffff) - 1;
                let s_neg = ((nc >> 16) & 0xffff) - 1;
                if dt <= 0.0 {
                    // DC operating point: windings decoupled (1kOhm shunt matches transient primary shunt)
                    ws.add_cond(na, nb, 1e-3);
                    ws.add_cond(s_pos, s_neg, 1e-3);
                } else {
                    let n_ratio = if val > 0.0 { val } else { 1.0 };
                    let g_s = 2.0; // 0.5 ohm effective secondary winding impedance
                    let vp_dc = if xfmr_slot < 32 { ws.xfmr_vp_dc[xfmr_slot] } else { 0.0 };

                    // Primary shunt loss (1kOhm) + coupled 4-terminal transformer matrix
                    ws.add_cond(na, nb, 1e-3 + n_ratio * n_ratio * g_s);
                    ws.add_cond(s_pos, s_neg, g_s);

                    // Symmetric cross-coupling between Primary (na, nb) and Secondary (s_pos, s_neg)
                    let g_cross = n_ratio * g_s;
                    let add_g = |ws: &mut MnaWorkspace, r_idx: i32, c_idx: i32, delta: f64| {
                        if r_idx >= 0 && (r_idx as usize) < ws.n && c_idx >= 0 && (c_idx as usize) < ws.n {
                            ws.g[(r_idx as usize) * MAX_NODES + (c_idx as usize)] += delta;
                        }
                    };
                    add_g(ws, na, s_pos, -g_cross);
                    add_g(ws, na, s_neg, g_cross);
                    add_g(ws, nb, s_pos, g_cross);
                    add_g(ws, nb, s_neg, -g_cross);
                    add_g(ws, s_pos, na, -g_cross);
                    add_g(ws, s_pos, nb, g_cross);
                    add_g(ws, s_neg, na, g_cross);
                    add_g(ws, s_neg, nb, -g_cross);

                    // Block DC offset from coupling primary -> secondary
                    if vp_dc != 0.0 {
                        ws.add_curr(nb, na, n_ratio * n_ratio * g_s * vp_dc);
                        ws.add_curr(s_pos, s_neg, g_cross * vp_dc);
                    }
                }
                xfmr_slot += 1;
            }
            _ => {}
        }
    }
    limited
}

fn solve_newton_step(
    ws: &mut MnaWorkspace,
    max_iters: usize,
    comp_count: usize,
    comp_kinds: &[i32],
    comp_a: &[i32],
    comp_b: &[i32],
    comp_c: &[i32],
    comp_val: &[f64],
    comp_extra: &[f64],
    src_count: usize,
    src_pos: &[i32],
    src_neg: &[i32],
    src_volts: &[f64],
    src_rint: &[f64],
    dt: f64,
    use_trap: bool,
    gmin_shunt: f64,
) -> (bool, bool) {
    let mut converged = false;
    for iter in 0..max_iters {
        let limited = stamp_nonlinear_and_linear(
            ws,
            comp_count,
            comp_kinds,
            comp_a,
            comp_b,
            comp_c,
            comp_val,
            comp_extra,
            src_count,
            src_pos,
            src_neg,
            src_volts,
            src_rint,
            dt,
            use_trap,
            gmin_shunt,
            iter > 0,
        );
        if !ws.solve_linear() {
            return (false, false);
        }

        let mut max_raw_diff = 0.0f64;
        for i in 0..ws.n {
            let d = (ws.v[i] - ws.v_newton[i]).abs();
            if d > max_raw_diff {
                max_raw_diff = d;
            }
            ws.v_newton[i] = ws.v[i];
        }

        if max_raw_diff < 1e-6 && !limited {
            converged = true;
            break;
        }
    }
    ws.v[..ws.n].copy_from_slice(&ws.v_newton[..ws.n]);
    (true, converged)
}

/// Solve DC steady-state operating point using Newton-Raphson.
/// Writes `n` node voltages into `out_voltages`. Returns 1 on success, 0 on failure.
#[no_mangle]
pub unsafe extern "C" fn solve_dc_wasm(
    n_nodes: usize,
    comp_count: usize,
    comp_kinds_ptr: *const i32,
    comp_a_ptr: *const i32,
    comp_b_ptr: *const i32,
    comp_c_ptr: *const i32,
    comp_val_ptr: *const f64,
    comp_extra_ptr: *const f64,
    src_count: usize,
    src_pos_ptr: *const i32,
    src_neg_ptr: *const i32,
    src_volts_ptr: *const f64,
    src_rint_ptr: *const f64,
    out_voltages_ptr: *mut f64,
) -> i32 {
    if n_nodes == 0 || n_nodes > MAX_NODES {
        return 0;
    }
    let comp_kinds = core::slice::from_raw_parts(comp_kinds_ptr, comp_count);
    let comp_a = core::slice::from_raw_parts(comp_a_ptr, comp_count);
    let comp_b = core::slice::from_raw_parts(comp_b_ptr, comp_count);
    let comp_c = core::slice::from_raw_parts(comp_c_ptr, comp_count);
    let comp_val = core::slice::from_raw_parts(comp_val_ptr, comp_count);
    let comp_extra = core::slice::from_raw_parts(comp_extra_ptr, comp_count);

    let src_pos = core::slice::from_raw_parts(src_pos_ptr, src_count);
    let src_neg = core::slice::from_raw_parts(src_neg_ptr, src_count);
    let src_volts = core::slice::from_raw_parts(src_volts_ptr, src_count);
    let src_rint = core::slice::from_raw_parts(src_rint_ptr, src_count);
    let out_v = core::slice::from_raw_parts_mut(out_voltages_ptr, n_nodes);

    let mut ws = MnaWorkspace::new(n_nodes);
    let (ok, converged) = solve_newton_step(
        &mut ws,
        80,
        comp_count,
        comp_kinds,
        comp_a,
        comp_b,
        comp_c,
        comp_val,
        comp_extra,
        src_count,
        src_pos,
        src_neg,
        src_volts,
        src_rint,
        0.0,
        false,
        0.0,
    );
    if !ok || !converged {
        // SPICE gmin stepping fallback: step extra shunt conductance down from 1e-3 S to 0 S
        let mut g_ws = MnaWorkspace::new(n_nodes);
        let gmin_steps = [1e-3, 1e-5, 1e-7, 1e-9, 1e-11, 0.0];
        let mut step_ok = true;
        for &gmin_s in &gmin_steps {
            let (s_ok, _) = solve_newton_step(
                &mut g_ws,
                50,
                comp_count,
                comp_kinds,
                comp_a,
                comp_b,
                comp_c,
                comp_val,
                comp_extra,
                src_count,
                src_pos,
                src_neg,
                src_volts,
                src_rint,
                0.0,
                false,
                gmin_s,
            );
            if !s_ok {
                step_ok = false;
                break;
            }
        }
        if step_ok {
            ws.v[..n_nodes].copy_from_slice(&g_ws.v[..n_nodes]);
        } else if !ok {
            return 0;
        }
    }
    out_v.copy_from_slice(&ws.v[..n_nodes]);
    1
}

/// Run full Trapezoidal (O(dt^2)) transient MNA simulation for dual-channel Oscilloscope.
#[no_mangle]
pub unsafe extern "C" fn solve_transient_wasm(
    n_nodes: usize,
    comp_count: usize,
    comp_kinds_ptr: *const i32,
    comp_a_ptr: *const i32,
    comp_b_ptr: *const i32,
    comp_c_ptr: *const i32,
    comp_val_ptr: *const f64,
    comp_extra_ptr: *const f64,
    dc_src_count: usize,
    dc_pos_ptr: *const i32,
    dc_neg_ptr: *const i32,
    dc_volts_ptr: *const f64,
    dc_rint_ptr: *const f64,
    ac_src_count: usize,
    ac_pos_ptr: *const i32,
    ac_neg_ptr: *const i32,
    ac_wave_ptr: *const i32,
    ac_freq_ptr: *const f64,
    ac_amp_ptr: *const f64,
    ac_dc_ptr: *const f64,
    ac_duty_ptr: *const f64,
    ac_rint_ptr: *const f64,
    warmup_steps: usize,
    warmup_dt: f64,
    sample_steps: usize,
    sample_dt: f64,
    phase_shift_sec: f64,
    ch1_idx: i32,
    ch1_gnd_idx: i32,
    ch2_idx: i32,
    ch2_gnd_idx: i32,
    out_ch1_ptr: *mut f64,
    out_ch2_ptr: *mut f64,
) -> i32 {
    if n_nodes == 0 || n_nodes > MAX_NODES {
        return 0;
    }
    let comp_kinds = core::slice::from_raw_parts(comp_kinds_ptr, comp_count);
    let comp_a = core::slice::from_raw_parts(comp_a_ptr, comp_count);
    let comp_b = core::slice::from_raw_parts(comp_b_ptr, comp_count);
    let comp_c = core::slice::from_raw_parts(comp_c_ptr, comp_count);
    let comp_val = core::slice::from_raw_parts(comp_val_ptr, comp_count);
    let comp_extra = core::slice::from_raw_parts(comp_extra_ptr, comp_count);

    let dc_pos = core::slice::from_raw_parts(dc_pos_ptr, dc_src_count);
    let dc_neg = core::slice::from_raw_parts(dc_neg_ptr, dc_src_count);
    let dc_volts = core::slice::from_raw_parts(dc_volts_ptr, dc_src_count);
    let dc_rint = core::slice::from_raw_parts(dc_rint_ptr, dc_src_count);

    let ac_pos = core::slice::from_raw_parts(ac_pos_ptr, ac_src_count);
    let ac_neg = core::slice::from_raw_parts(ac_neg_ptr, ac_src_count);
    let ac_wave = core::slice::from_raw_parts(ac_wave_ptr, ac_src_count);
    let ac_freq = core::slice::from_raw_parts(ac_freq_ptr, ac_src_count);
    let ac_amp = core::slice::from_raw_parts(ac_amp_ptr, ac_src_count);
    let ac_dc = core::slice::from_raw_parts(ac_dc_ptr, ac_src_count);
    let ac_duty = core::slice::from_raw_parts(ac_duty_ptr, ac_src_count);
    let ac_rint = core::slice::from_raw_parts(ac_rint_ptr, ac_src_count);

    let out_ch1 = core::slice::from_raw_parts_mut(out_ch1_ptr, sample_steps);
    let out_ch2 = core::slice::from_raw_parts_mut(out_ch2_ptr, sample_steps);

    let total_src = (dc_src_count + ac_src_count).min(32);
    let mut s_pos = [0i32; 32];
    let mut s_neg = [0i32; 32];
    let mut s_volts = [0.0f64; 32];
    let mut s_rint = [0.5f64; 32];

    for i in 0..dc_src_count.min(32) {
        s_pos[i] = dc_pos[i];
        s_neg[i] = dc_neg[i];
        s_volts[i] = dc_volts[i];
        s_rint[i] = dc_rint[i];
    }
    for j in 0..ac_src_count.min(32 - dc_src_count.min(32)) {
        let idx = dc_src_count + j;
        s_pos[idx] = ac_pos[j];
        s_neg[idx] = ac_neg[j];
        s_rint[idx] = ac_rint[j];
    }

    let mut ws = MnaWorkspace::new(n_nodes);

    let update_cap_currents = |ws: &mut MnaWorkspace, dt_val: f64, use_trap: bool| {
        let mut cap_slot = 0usize;
        for i in 0..comp_count {
            if comp_kinds[i] == KIND_CAPACITOR {
                if cap_slot < 128 && dt_val > 0.0 {
                    let na = comp_a[i];
                    let nb = comp_b[i];
                    let va = if na >= 0 && (na as usize) < ws.n { ws.v[na as usize] } else { 0.0 };
                    let vb = if nb >= 0 && (nb as usize) < ws.n { ws.v[nb as usize] } else { 0.0 };
                    let va_p = if na >= 0 && (na as usize) < ws.n { ws.v_prev[na as usize] } else { 0.0 };
                    let vb_p = if nb >= 0 && (nb as usize) < ws.n { ws.v_prev[nb as usize] } else { 0.0 };
                    let dv = (va - vb) - (va_p - vb_p);
                    if use_trap {
                        ws.cap_i_prev[cap_slot] = (2.0 * comp_val[i] / dt_val) * dv - ws.cap_i_prev[cap_slot];
                    } else {
                        ws.cap_i_prev[cap_slot] = (comp_val[i] / dt_val) * dv;
                    }
                }
                cap_slot += 1;
            }
        }
        ws.v_prev[..ws.n].copy_from_slice(&ws.v[..ws.n]);
    };

    // SPICE .OP initialization (capacitors open-circuit, AC sources at DC offset) so DC-biased circuits start settled
    {
        for j in 0..ac_src_count.min(32 - dc_src_count.min(32)) {
            let idx = dc_src_count + j;
            s_volts[idx] = ac_dc[j];
        }
        let (op_ok, _) = solve_newton_step(
            &mut ws,
            60,
            comp_count,
            comp_kinds,
            comp_a,
            comp_b,
            comp_c,
            comp_val,
            comp_extra,
            total_src,
            &s_pos[..total_src],
            &s_neg[..total_src],
            &s_volts[..total_src],
            &s_rint[..total_src],
            0.0,
            false,
            0.0,
        );
        if op_ok {
            ws.v_prev[..ws.n].copy_from_slice(&ws.v[..ws.n]);
            let mut xs = 0usize;
            for i in 0..comp_count {
                if comp_kinds[i] == KIND_TRANSFORMER && xs < 32 {
                    ws.xfmr_vp_dc[xs] = ws.node_v(comp_a[i], false) - ws.node_v(comp_b[i], false);
                    xs += 1;
                }
            }
        }
    }

    // Warmup steps (step 0 uses Backward Euler to avoid trapezoidal ringing)
    for s in 0..warmup_steps {
        let t = phase_shift_sec - ((warmup_steps - s) as f64) * warmup_dt;
        for j in 0..ac_src_count.min(32 - dc_src_count.min(32)) {
            let idx = dc_src_count + j;
            s_volts[idx] = ac_dc[j] + ac_amp[j] * eval_waveform(ac_wave[j], t * ac_freq[j], ac_duty[j], s);
        }
        let use_trap = s > 0;
        let (ok, _) = solve_newton_step(
            &mut ws,
            24,
            comp_count,
            comp_kinds,
            comp_a,
            comp_b,
            comp_c,
            comp_val,
            comp_extra,
            total_src,
            &s_pos[..total_src],
            &s_neg[..total_src],
            &s_volts[..total_src],
            &s_rint[..total_src],
            warmup_dt,
            use_trap,
            0.0,
        );
        if !ok {
            return 0;
        }
        update_cap_currents(&mut ws, warmup_dt, use_trap);
    }

    // Displayed sample steps (Trapezoidal O(dt^2))
    for i in 0..sample_steps {
        let t = (i as f64) * sample_dt + phase_shift_sec;
        for j in 0..ac_src_count.min(32 - dc_src_count.min(32)) {
            let idx = dc_src_count + j;
            s_volts[idx] = ac_dc[j] + ac_amp[j] * eval_waveform(ac_wave[j], t * ac_freq[j], ac_duty[j], i);
        }
        let use_trap = warmup_steps > 0 || i > 0;
        let (ok, _) = solve_newton_step(
            &mut ws,
            24,
            comp_count,
            comp_kinds,
            comp_a,
            comp_b,
            comp_c,
            comp_val,
            comp_extra,
            total_src,
            &s_pos[..total_src],
            &s_neg[..total_src],
            &s_volts[..total_src],
            &s_rint[..total_src],
            sample_dt,
            use_trap,
            0.0,
        );
        if !ok {
            return 0;
        }
        update_cap_currents(&mut ws, sample_dt, use_trap);

        let v1 = ws.node_v(ch1_idx, false) - ws.node_v(ch1_gnd_idx, false);
        let v2 = ws.node_v(ch2_idx, false) - ws.node_v(ch2_gnd_idx, false);
        out_ch1[i] = v1;
        out_ch2[i] = v2;
    }

    1
}
