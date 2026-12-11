const canvas = document.getElementById("background");
const ctx = canvas.getContext("2d");

/* ------------------------------------------------------------------ */
/*  Activity (pause rendering when the tab is hidden / unfocused)      */
/* ------------------------------------------------------------------ */

let isActive = true;

function updateActivity() {
    isActive = document.hasFocus() && !document.hidden;
}

window.addEventListener("focus", updateActivity);
window.addEventListener("blur", updateActivity);
document.addEventListener("visibilitychange", updateActivity);

updateActivity();

/* ------------------------------------------------------------------ */
/*  Configuration: everything you'll want to fine-tune is here         */
/*  (distances are in canvas pixels, speeds in canvas pixels / second) */
/* ------------------------------------------------------------------ */

const CONFIG = {
    // Low-resolution rendering for a softer, smoother result
    scale: 2,

    // --- Size ---
    baseRadius: 90,
    radiusMin: 0.65,        // -35%
    radiusMax: 1.10,        // +10%
    maxRadius: 150,         // cap after merges

    // --- Speed ---
    baseSpeed: Math.hypot(12, 2),   // speed of your original blob
    speedMin: 1.1,                  // +10%
    speedMax: 2.3,                  // x2.3

    // --- Drift ---
    // Max sideways push of the "current", multiplied by each blob's own factor
    driftStrengthX: 4,
    driftStrengthY: 6,
    driftFactorMin: 0.5,    // each blob gets a random factor in this range
    driftFactorMax: 1.5,
    directionChange: 0.00015,
    directionChangeVariance: 0.4,   // +/-40% per blob

    // --- Population ---
    minBlobs: 2,                    // we (almost) always want at least this many present
    softMaxBlobs: 5,                // at or above this, only empty-side spawns are allowed
    hardMaxBlobs: 7,                // absolute ceiling (reachable only through empty-side spawns)
    initialBlobs: 3,
    spawnCooldown: 2500,            // ms minimum between two spawns
    urgentSpawnCooldown: 800,       // shorter cooldown while fewer than minBlobs are present
    // Spawn chance per second depending on how many blobs are present (index = count).
    // The fewer there are, the more intense the spawning.
    spawnRates: [4, 2, 0.15, 0.08, 0.03, 0],
    // The screen is split in 3 vertical slices. If the left or the right slice
    // contains no blob, that side gets this extra spawn chance per second
    // (per empty side), and it can go past the soft max.
    sideFraction: 1 / 3,
    emptySideRate: 0.4,
    spawnAngleSpread: Math.PI / 3,  // +/-60 degrees around the inward direction
    maxTimeBeforeEntering: 40,      // seconds; safety net for blobs that never show up

    // --- Merging ---
    mergeDistanceRatio: 0.6,        // merge when distance < (r1 + r2) * ratio
    mergeEase: 2,                   // how fast sizes / velocities settle after a merge
    absorbPull: 3,                  // how fast the absorbed blob is pulled into the other

    // --- Shape wobble (each blob gets its own random combination) ---
    shapeHarmonics: [2, 3, 4, 5, 6],  // possible lobe counts to pick from
    shapeWaveCount: 3,                // how many waves are combined per blob
    shapeAmplitudeMin: 0.18,          // total deformation strength per blob (fraction of radius)
    shapeAmplitudeMax: 0.31,
    shapeSpeedMin: 0.0003,            // radians per ms (direction is random)
    shapeSpeedMax: 0.0012,

    // --- Rendering ---
    fieldThreshold: 0.25,          // field value at which the edge of a blob appears
    edgeSoftness: 0.2,              // +/- fraction of the threshold used for the soft edge
    colorDepth: 1.1,                // field value at which the colour is fully "inside"
    gradient: [
        [255, 215, 64],             // outside: yellow
        [255, 140, 30],             // middle: orange
        [235, 55, 35]               // inside: orange-red
    ]
};

/* ------------------------------------------------------------------ */
/*  Constants derived from the config                                  */
/* ------------------------------------------------------------------ */

const TAU = Math.PI * 2;

// Maximum value of the deformation: the waves' amplitudes always add up to
// at most shapeAmplitudeMax
const MAX_DEFORMATION = 1 + CONFIG.shapeAmplitudeMax;

// With the kernel (1 - d²/R²)², the field equals `fieldThreshold` at
// d² = R² * (1 - sqrt(threshold)). REACH makes that distance equal the
// blob's visible radius, so `radius` really is the visible radius.
const REACH = 1 / Math.sqrt(1 - Math.sqrt(CONFIG.fieldThreshold));

const MIN_SPEED = CONFIG.baseSpeed * CONFIG.speedMin;
const MAX_SPEED = CONFIG.baseSpeed * CONFIG.speedMax;

/* ------------------------------------------------------------------ */
/*  Canvas / buffers                                                   */
/* ------------------------------------------------------------------ */

let imageData = null;
let field = null;

function resize() {
    canvas.width = Math.max(1, Math.round(window.innerWidth / CONFIG.scale));
    canvas.height = Math.max(1, Math.round(window.innerHeight / CONFIG.scale));

    imageData = ctx.createImageData(canvas.width, canvas.height);
    field = new Float32Array(canvas.width * canvas.height);
}

window.addEventListener("resize", resize);
resize();

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function rand(min, max) {
    return min + Math.random() * (max - min);
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function smoothstep(a, b, value) {
    const t = clamp((value - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
}

/* ------------------------------------------------------------------ */
/*  Blobs                                                              */
/* ------------------------------------------------------------------ */

const blobs = [];
let lastSpawnTime = -Infinity;

// Picks a point just outside the screen, plus the direction pointing inward.
// `side` ("left" / "right") restricts it to that third of the screen.
function pickSpawnPoint(margin, side) {
    const width = canvas.width;
    const height = canvas.height;

    let xMin = 0;
    let xMax = width;
    let allowLeft = true;
    let allowRight = true;

    if (side === "left") {
        xMax = width * CONFIG.sideFraction;
        allowRight = false;
    } else if (side === "right") {
        xMin = width * (1 - CONFIG.sideFraction);
        allowLeft = false;
    }

    // Edges are weighted by how much of them is allowed
    const options = [
        { edge: "top", weight: xMax - xMin },
        { edge: "bottom", weight: xMax - xMin }
    ];
    if (allowLeft) options.push({ edge: "left", weight: height });
    if (allowRight) options.push({ edge: "right", weight: height });

    const total = options.reduce((sum, option) => sum + option.weight, 0);
    let pick = Math.random() * total;
    let chosen = options[options.length - 1];

    for (const option of options) {
        if (pick < option.weight) {
            chosen = option;
            break;
        }
        pick -= option.weight;
    }

    switch (chosen.edge) {
        case "top":
            return { x: rand(xMin, xMax), y: -margin, inward: Math.PI / 2 };
        case "bottom":
            return { x: rand(xMin, xMax), y: height + margin, inward: -Math.PI / 2 };
        case "left":
            return { x: -margin, y: rand(0, height), inward: 0 };
        default:
            return { x: width + margin, y: rand(0, height), inward: Math.PI };
    }
}

// Builds a random shape-wobble for one blob: a few waves around its outline,
// each with its own lobe count, strength, speed, direction and starting phase.
function createShape() {
    const pool = [...CONFIG.shapeHarmonics];
    const waves = [];

    for (let i = 0; i < CONFIG.shapeWaveCount && pool.length > 0; i++) {
        const harmonic = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];

        waves.push({
            harmonic,
            // Higher harmonics tend to be weaker, which keeps outlines smooth
            amplitude: rand(0.4, 1) / Math.sqrt(harmonic),
            speed: rand(CONFIG.shapeSpeedMin, CONFIG.shapeSpeedMax) * (Math.random() < 0.5 ? -1 : 1),
            phase: Math.random() * TAU
        });
    }

    // Scale the amplitudes so they add up to a random total for this blob
    const sum = waves.reduce((acc, wave) => acc + wave.amplitude, 0);
    const total = rand(CONFIG.shapeAmplitudeMin, CONFIG.shapeAmplitudeMax);

    for (const wave of waves) {
        wave.amplitude = (wave.amplitude / sum) * total;
    }

    return waves;
}

function createBlob({ onScreen = false, side = null } = {}) {
    const width = canvas.width;
    const height = canvas.height;

    const radius = CONFIG.baseRadius * rand(CONFIG.radiusMin, CONFIG.radiusMax);
    const speed = rand(MIN_SPEED, MAX_SPEED);
    const margin = radius * MAX_DEFORMATION + 2;

    let x, y, angle;

    if (onScreen) {
        // Initial blobs: random position, trying not to overlap existing ones
        for (let attempt = 0; attempt < 30; attempt++) {
            x = rand(0, width);
            y = rand(0, height);

            const tooClose = blobs.some(other =>
                Math.hypot(other.x - x, other.y - y) < (radius + other.radius) * 1.2
            );

            if (!tooClose) break;
        }

        angle = rand(0, TAU);
    } else {
        // Spawn just outside an edge, heading roughly inward,
        // trying not to appear right on top of another blob
        let point = null;

        for (let attempt = 0; attempt < 10; attempt++) {
            point = pickSpawnPoint(margin, side);

            const tooClose = blobs.some(other =>
                !other.absorbedBy &&
                Math.hypot(other.x - point.x, other.y - point.y) < radius + other.radius
            );

            if (!tooClose) break;
        }

        x = point.x;
        y = point.y;
        angle = point.inward + rand(-CONFIG.spawnAngleSpread, CONFIG.spawnAngleSpread);
    }

    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed;

    return {
        x,
        y,

        radius,
        targetRadius: radius,

        // Base velocity (eases toward the target after a merge)
        vx,
        vy,
        targetVx: vx,
        targetVy: vy,

        // Drift factors: decided at spawn, fixed (until a merge averages them)
        driftFactorX: rand(CONFIG.driftFactorMin, CONFIG.driftFactorMax) * CONFIG.driftStrengthX,
        driftFactorY: rand(CONFIG.driftFactorMin, CONFIG.driftFactorMax) * CONFIG.driftStrengthY,

        // Current drift: the actual push applied right now (updated every frame)
        driftX: 0,
        driftY: 0,

        // Each blob has its own current rhythm and phase
        directionChange: CONFIG.directionChange *
            (1 + rand(-CONFIG.directionChangeVariance, CONFIG.directionChangeVariance)),
        phase: Math.random() * TAU,

        // Own random shape wobble, so blobs don't deform alike
        shape: createShape(),

        age: 0,
        hasEntered: onScreen,
        absorbedBy: null
    };
}

function countActiveBlobs() {
    let count = 0;
    for (const blob of blobs) {
        if (!blob.absorbedBy) count++;
    }
    return count;
}

function isFullyOffscreen(blob) {
    const m = blob.radius * MAX_DEFORMATION;

    return blob.x < -m
        || blob.x > canvas.width + m
        || blob.y < -m
        || blob.y > canvas.height + m;
}

function moveBlob(blob, time, deltaTime) {
    blob.age += deltaTime;

    // A blob being absorbed shrinks and is pulled into the one absorbing it
    if (blob.absorbedBy) {
        const pull = 1 - Math.exp(-deltaTime * CONFIG.absorbPull);
        const shrink = 1 - Math.exp(-deltaTime * CONFIG.mergeEase * 1.5);

        blob.x += (blob.absorbedBy.x - blob.x) * pull;
        blob.y += (blob.absorbedBy.y - blob.y) * pull;
        blob.radius -= blob.radius * shrink;
        return;
    }

    // Ease size and velocity toward their targets (smooths merges)
    const ease = 1 - Math.exp(-deltaTime * CONFIG.mergeEase);

    blob.radius += (blob.targetRadius - blob.radius) * ease;
    blob.vx += (blob.targetVx - blob.vx) * ease;
    blob.vy += (blob.targetVy - blob.vy) * ease;

    // Current drift = slowly changing current * this blob's drift factor
    blob.driftX = Math.sin(time * blob.directionChange + blob.phase) * blob.driftFactorX;
    blob.driftY = Math.cos(time * blob.directionChange * 0.7 + blob.phase) * blob.driftFactorY;

    // Apply movement, accounting for elapsed time
    blob.x += (blob.vx + blob.driftX) * deltaTime;
    blob.y += (blob.vy + blob.driftY) * deltaTime;
}

function mergeBlobs(a, b) {
    const survivor = a.targetRadius >= b.targetRadius ? a : b;
    const absorbed = survivor === a ? b : a;

    // Fluids: areas add up, so the new radius is sqrt(r1² + r2²)
    const areaS = survivor.targetRadius * survivor.targetRadius;
    const areaA = absorbed.targetRadius * absorbed.targetRadius;
    const totalArea = areaS + areaA;

    survivor.targetRadius = Math.min(Math.sqrt(totalArea), CONFIG.maxRadius);

    // Velocity: area-weighted average of both blobs
    let vx = (survivor.targetVx * areaS + absorbed.targetVx * areaA) / totalArea;
    let vy = (survivor.targetVy * areaS + absorbed.targetVy * areaA) / totalArea;
    let speed = Math.hypot(vx, vy);

    // If the two cancelled each other out, keep the bigger blob's direction
    if (speed < 0.001) {
        vx = survivor.targetVx;
        vy = survivor.targetVy;
        speed = Math.hypot(vx, vy);
    }

    // Make sure the result still moves at a decent speed
    const newSpeed = clamp(speed, MIN_SPEED, MAX_SPEED);

    survivor.targetVx = (vx / speed) * newSpeed;
    survivor.targetVy = (vy / speed) * newSpeed;

    // Blend the drift factors too
    survivor.driftFactorX = (survivor.driftFactorX * areaS + absorbed.driftFactorX * areaA) / totalArea;
    survivor.driftFactorY = (survivor.driftFactorY * areaS + absorbed.driftFactorY * areaA) / totalArea;

    survivor.hasEntered = survivor.hasEntered || absorbed.hasEntered;
    absorbed.absorbedBy = survivor;
}

function handleMerges() {
    for (let i = 0; i < blobs.length; i++) {
        const a = blobs[i];
        if (a.absorbedBy) continue;

        for (let j = i + 1; j < blobs.length; j++) {
            const b = blobs[j];
            if (b.absorbedBy || a.absorbedBy) continue;

            const distance = Math.hypot(a.x - b.x, a.y - b.y);

            if (distance < (a.radius + b.radius) * CONFIG.mergeDistanceRatio) {
                mergeBlobs(a, b);
            }
        }
    }
}

function handleDespawns() {
    for (let i = blobs.length - 1; i >= 0; i--) {
        const blob = blobs[i];

        // Fully absorbed
        if (blob.absorbedBy) {
            if (blob.radius < 1.5) blobs.splice(i, 1);
            continue;
        }

        if (!isFullyOffscreen(blob)) {
            blob.hasEntered = true;
            continue;
        }

        // Only despawn once it has been on screen at least once,
        // so a freshly spawned blob isn't removed before it appears
        if (blob.hasEntered || blob.age > CONFIG.maxTimeBeforeEntering) {
            blobs.splice(i, 1);
        }
    }
}

// Blobs that count as "present": not being absorbed, and not already on their
// way out (entered the screen before, centre now outside). This lets the
// spawner anticipate a departure instead of waiting for the screen to empty.
function getPresentBlobs() {
    return blobs.filter(blob => {
        if (blob.absorbedBy) return false;

        const centreOutside = blob.x < 0
            || blob.x > canvas.width
            || blob.y < 0
            || blob.y > canvas.height;

        return !(blob.hasEntered && centreOutside);
    });
}

// A side is empty when no present blob has its centre in that third of the screen
// (a blob that has just spawned outside that edge counts as being there)
function getEmptySides(present) {
    const width = canvas.width;
    const sides = [];

    if (!present.some(blob => blob.x < width * CONFIG.sideFraction)) {
        sides.push("left");
    }

    if (!present.some(blob => blob.x > width * (1 - CONFIG.sideFraction))) {
        sides.push("right");
    }

    return sides;
}

function handleSpawns(time, deltaTime) {
    const total = countActiveBlobs();

    if (total >= CONFIG.hardMaxBlobs) return;

    const present = getPresentBlobs();
    const emptySides = getEmptySides(present);

    const cooldown = present.length < CONFIG.minBlobs
        ? CONFIG.urgentSpawnCooldown
        : CONFIG.spawnCooldown;

    if (time - lastSpawnTime < cooldown) return;

    // Regular spawning: more intense the fewer blobs there are,
    // and nothing at all once the soft max is reached
    const rates = CONFIG.spawnRates;
    const regularRate = total < CONFIG.softMaxBlobs
        ? rates[Math.min(present.length, rates.length - 1)]
        : 0;

    // Empty-side spawning: can go beyond the soft max
    const sideRate = emptySides.length * CONFIG.emptySideRate;

    const totalRate = regularRate + sideRate;
    if (totalRate <= 0) return;

    // Convert "chance per second" into a chance for this frame
    if (Math.random() >= 1 - Math.exp(-totalRate * deltaTime)) return;

    // Decide which kind of spawn it was
    if (Math.random() < sideRate / totalRate) {
        const side = emptySides[Math.floor(Math.random() * emptySides.length)];
        blobs.push(createBlob({ side }));
    } else {
        blobs.push(createBlob());
    }

    lastSpawnTime = time;
}

function updateBlobs(time, deltaTime) {
    for (const blob of blobs) {
        moveBlob(blob, time, deltaTime);
    }

    handleMerges();
    handleDespawns();
    handleSpawns(time, deltaTime);
}

// Start with a few blobs already on screen
for (let i = 0; i < CONFIG.initialBlobs; i++) {
    blobs.push(createBlob({ onScreen: true }));
}

/* ------------------------------------------------------------------ */
/*  Rendering                                                          */
/* ------------------------------------------------------------------ */

// Per-blob lookup table of "reach squared" by angle, so we avoid
// recomputing the deformation (3 sin/cos) for every pixel.
const ANGLE_STEPS = 256;
const reachTable = new Float32Array(ANGLE_STEPS);

function buildReachTable(blob, time) {
    const waves = blob.shape;

    for (let i = 0; i < ANGLE_STEPS; i++) {
        const angle = -Math.PI + ((i + 0.5) / ANGLE_STEPS) * TAU;

        // Organic deformation: this blob's own waves added together
        let deformation = 1;

        for (const wave of waves) {
            deformation += wave.amplitude
                * Math.sin(angle * wave.harmonic + time * wave.speed + wave.phase);
        }

        const reach = blob.radius * deformation * REACH;
        reachTable[i] = reach * reach;
    }
}

function addBlobToField(blob, time, width, height) {
    if (blob.radius < 1) return;

    buildReachTable(blob, time);

    // Only visit pixels the blob can possibly influence
    const maxReach = blob.radius * MAX_DEFORMATION * REACH;
    const maxReachSquared = maxReach * maxReach;

    const x0 = Math.max(0, Math.floor(blob.x - maxReach));
    const x1 = Math.min(width - 1, Math.ceil(blob.x + maxReach));
    const y0 = Math.max(0, Math.floor(blob.y - maxReach));
    const y1 = Math.min(height - 1, Math.ceil(blob.y + maxReach));

    if (x0 > x1 || y0 > y1) return;

    for (let y = y0; y <= y1; y++) {
        const dy = y - blob.y;
        const row = y * width;

        for (let x = x0; x <= x1; x++) {
            const dx = x - blob.x;
            const distanceSquared = dx * dx + dy * dy;

            if (distanceSquared >= maxReachSquared) continue;

            const angle = Math.atan2(dy, dx);
            let index = ((angle + Math.PI) / TAU * ANGLE_STEPS) | 0;
            if (index >= ANGLE_STEPS) index = ANGLE_STEPS - 1;

            const reachSquared = reachTable[index];

            if (distanceSquared < reachSquared) {
                // Finite-reach kernel: smooth, and adds up between blobs
                const v = 1 - distanceSquared / reachSquared;
                field[row + x] += v * v;
            }
        }
    }
}

function draw(time) {
    const width = canvas.width;
    const height = canvas.height;
    const pixels = imageData.data;

    field.fill(0);

    for (const blob of blobs) {
        addBlobToField(blob, time, width, height);
    }

    const threshold = CONFIG.fieldThreshold;
    const edgeLow = threshold * (1 - CONFIG.edgeSoftness);
    const edgeHigh = threshold * (1 + CONFIG.edgeSoftness);
    const [c0, c1, c2] = CONFIG.gradient;

    for (let i = 0, p = 0; i < field.length; i++, p += 4) {
        const f = field[i];

        if (f < edgeLow) {
            pixels[p + 3] = 0;
            continue;
        }

        // Convert the field into a smooth visible shape
        const alpha = smoothstep(edgeLow, edgeHigh, f);

        // Gradient: yellow at the edge -> orange -> orange-red in the core
        const t = smoothstep(threshold, CONFIG.colorDepth, f);

        let from, to, k;
        if (t < 0.5) {
            from = c0; to = c1; k = t * 2;
        } else {
            from = c1; to = c2; k = (t - 0.5) * 2;
        }

        pixels[p]     = from[0] + (to[0] - from[0]) * k;
        pixels[p + 1] = from[1] + (to[1] - from[1]) * k;
        pixels[p + 2] = from[2] + (to[2] - from[2]) * k;
        pixels[p + 3] = alpha * 255;
    }

    ctx.putImageData(imageData, 0, 0);
}

/* ------------------------------------------------------------------ */
/*  Main loop                                                          */
/* ------------------------------------------------------------------ */

let lastTime = null;

function animate(time) {
    if (isActive) {
        const deltaTime = lastTime === null
            ? 0
            : Math.min((time - lastTime) / 1000, 0.05);

        updateBlobs(time, deltaTime);
        draw(time);
    }

    lastTime = time;

    requestAnimationFrame(animate);
}

// Visitors who asked their system to reduce motion get one still picture
// instead of the animation (it is redrawn if the window is resized).
if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    draw(0);
    window.addEventListener("resize", () => draw(0));
} else {
    requestAnimationFrame(animate);
}
