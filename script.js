// Game Canvas and Context
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Game State
let gameState = 'menu'; // menu, playing, paused, gameOver, waveComplete
let animationId;
let lastTime = 0;

// Game Variables
let score = 0;
let health = 100;
let ammo = 30;
let maxAmmo = 30;
let wave = 1;
let isReloading = false;
let reloadTime = 0;
let waveTimer = 0;
let waveDuration = 30000; // 30 seconds per wave

// Mouse tracking for aiming
let mouseX = canvas.width / 2;
let mouseY = canvas.height / 2;

// Audio Context for sound effects
let audioContext;
let isSoundEnabled = true;

// Initialize audio
function initAudio() {
    if (!audioContext) {
        try {
            audioContext = new (window.AudioContext || window.webkitAudioContext)();
        } catch (e) {
            console.log('Audio not supported');
            isSoundEnabled = false;
        }
    }
}

// Create sound effects
function playSound(frequency, duration, type = 'sine', volume = 0.3) {
    if (!audioContext || !isSoundEnabled) return;
    
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
    
    gainNode.gain.setValueAtTime(0, audioContext.currentTime);
    gainNode.gain.linearRampToValueAtTime(volume, audioContext.currentTime + 0.01);
    gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + duration);
    
    oscillator.start(audioContext.currentTime);
    oscillator.stop(audioContext.currentTime + duration);
}

function playShootSound() {
    playSound(300, 0.1, 'square', 0.5);
    setTimeout(() => playSound(200, 0.05, 'square', 0.3), 50);
}

function playHitSound() {
    playSound(150, 0.2, 'sawtooth', 0.4);
}

function playReloadSound() {
    playSound(400, 0.3, 'triangle', 0.3);
    setTimeout(() => playSound(600, 0.2, 'triangle', 0.2), 200);
}

function playMonsterDeathSound() {
    playSound(100, 0.5, 'sawtooth', 0.6);
    setTimeout(() => playSound(80, 0.3, 'sawtooth', 0.4), 200);
}

function playWaveCompleteSound() {
    const frequencies = [523, 659, 784, 1047]; // C major chord
    frequencies.forEach((freq, index) => {
        setTimeout(() => playSound(freq, 0.5, 'sine', 0.3), index * 100);
    });
}

// Game objects arrays
let monsters = [];
let bullets = [];
let particles = [];
let waterParticles = [];
let bloodEffects = [];

// Camera shake
let cameraShake = { x: 0, y: 0, intensity: 0 };

// Monster types
const MONSTER_TYPES = {
    SHARK: {
        name: 'Shark',
        color: '#64748b',
        size: 60,
        health: 2,
        speed: 2,
        points: 50,
        attackDamage: 15,
        rarity: 'common'
    },
    KRAKEN: {
        name: 'Kraken',
        color: '#7c3aed',
        size: 90,
        health: 4,
        speed: 1,
        points: 100,
        attackDamage: 25,
        rarity: 'uncommon'
    },
    LEVIATHAN: {
        name: 'Leviathan',
        color: '#059669',
        size: 120,
        health: 6,
        speed: 0.8,
        points: 200,
        attackDamage: 35,
        rarity: 'rare'
    },
    EL_GRAN_MAJA: {
        name: 'El Gran Maja',
        color: '#8B0000',
        size: 180,
        health: 15,
        speed: 0.5,
        points: 500,
        attackDamage: 50,
        rarity: 'legendary',
        specialAbility: 'tsunami_wave'
    },
    BLOOP: {
        name: 'The Bloop',
        color: '#2D1B69',
        size: 220,
        health: 25,
        speed: 0.3,
        points: 1000,
        attackDamage: 75,
        rarity: 'mythical',
        specialAbility: 'sonic_boom'
    }
};

// Sea Monster class
class SeaMonster {
    constructor(x, y, type) {
        this.x = x;
        this.y = y;
        this.type = type;
        this.health = type.health;
        this.maxHealth = type.health;
        this.size = type.size;
        this.speed = type.speed + Math.random() * 0.5;
        this.angle = Math.random() * Math.PI * 2;
        this.targetAngle = this.angle;
        this.attackCooldown = 0;
        this.depth = 0.5 + Math.random() * 0.5; // 0.5 to 1.0 (closer to camera = larger)
        this.swimPattern = Math.random() * 3; // Different swim behaviors
        this.tentacles = []; // For kraken
        this.fins = []; // For all monsters
        this.isAttacking = false;
        this.attackTimer = 0;
        this.bloodTimer = 0;
        
        // Initialize tentacles for kraken
        if (type === MONSTER_TYPES.KRAKEN) {
            for (let i = 0; i < 6; i++) {
                this.tentacles.push({
                    angle: (Math.PI * 2 / 6) * i,
                    length: this.size * 0.8,
                    wave: Math.random() * Math.PI * 2
                });
            }
        }
        
        // Initialize fins
        this.fins = [
            { angle: -Math.PI/3, size: this.size * 0.3 },
            { angle: Math.PI/3, size: this.size * 0.3 },
            { angle: Math.PI, size: this.size * 0.4 } // tail fin
        ];
    }
    
    update(deltaTime) {
        // Update swim pattern
        const centerX = canvas.width / 2;
        const centerY = canvas.height / 2;
        
        if (this.swimPattern === 0) {
            // Circular swimming
            this.targetAngle += 0.02;
        } else if (this.swimPattern === 1) {
            // Hunt player (move toward center)
            this.targetAngle = Math.atan2(centerY - this.y, centerX - this.x);
        } else {
            // Erratic swimming
            if (Math.random() < 0.02) {
                this.targetAngle += (Math.random() - 0.5) * 0.5;
            }
        }
        
        // Smooth angle transition
        let angleDiff = this.targetAngle - this.angle;
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
        this.angle += angleDiff * 0.05;
        
        // Move monster
        const speedMultiplier = this.depth; // Closer monsters move faster on screen
        this.x += Math.cos(this.angle) * this.speed * speedMultiplier;
        this.y += Math.sin(this.angle) * this.speed * speedMultiplier;
        
        // Wrap around screen edges
        if (this.x < -this.size) this.x = canvas.width + this.size;
        if (this.x > canvas.width + this.size) this.x = -this.size;
        if (this.y < -this.size) this.y = canvas.height + this.size;
        if (this.y > canvas.height + this.size) this.y = -this.size;
        
        // Update tentacles for kraken
        if (this.type === MONSTER_TYPES.KRAKEN) {
            this.tentacles.forEach(tentacle => {
                tentacle.wave += 0.1;
                tentacle.currentLength = tentacle.length + Math.sin(tentacle.wave) * 20;
            });
        }
        
        // Attack logic
        this.attackCooldown -= deltaTime;
        const distToCenter = Math.sqrt(Math.pow(centerX - this.x, 2) + Math.pow(centerY - this.y, 2));
        
        if (distToCenter < this.size * 2 && this.attackCooldown <= 0) {
            this.attack();
            this.attackCooldown = 2000 + Math.random() * 3000; // 2-5 seconds
        }
        
        // Update attack animation
        if (this.isAttacking) {
            this.attackTimer -= deltaTime;
            if (this.attackTimer <= 0) {
                this.isAttacking = false;
            }
        }
        
        // Update blood effect
        if (this.bloodTimer > 0) {
            this.bloodTimer -= deltaTime;
        }
    }
    
    attack() {
        this.isAttacking = true;
        this.attackTimer = 500;
        
        // Damage player
        takeDamage(this.type.attackDamage);
        
        // Screen shake
        cameraShake.intensity = 10;
        
        playHitSound();
    }
    
    takeDamage(damage) {
        this.health -= damage;
        this.bloodTimer = 300; // Blood effect duration
        
        // Create blood particles
        createBloodEffect(this.x, this.y);
        
        if (this.health <= 0) {
            this.die();
            return true; // Monster died
        }
        return false; // Monster still alive
    }
    
    die() {
        // Create death particles
        createParticleExplosion(this.x, this.y, this.type.color, 15);
        
        // Add score
        score += this.type.points;
        updateScore();
        
        playMonsterDeathSound();
        
        // Screen shake
        cameraShake.intensity = 5;
    }
    
    draw() {
        ctx.save();
        
        // Apply depth scaling
        const scale = this.depth;
        const drawSize = this.size * scale;
        
        // Apply camera shake
        ctx.translate(cameraShake.x, cameraShake.y);
        
        ctx.translate(this.x, this.y);
        ctx.rotate(this.angle);
        ctx.scale(scale, scale);
        
        // Draw monster based on type
        if (this.type === MONSTER_TYPES.SHARK) {
            this.drawShark();
        } else if (this.type === MONSTER_TYPES.KRAKEN) {
            this.drawKraken();
        } else if (this.type === MONSTER_TYPES.LEVIATHAN) {
            this.drawLeviathan();
        } else if (this.type === MONSTER_TYPES.EL_GRAN_MAJA) {
            this.drawElGranMaja();
        } else if (this.type === MONSTER_TYPES.BLOOP) {
            this.drawBloop();
        }
        
        ctx.restore();
        
        // Draw health bar
        this.drawHealthBar();
    }
    
    drawShark() {
        const size = this.size;
        
        // Shark body
        ctx.fillStyle = this.type.color;
        if (this.bloodTimer > 0) {
            ctx.fillStyle = '#dc2626'; // Red when damaged
        }
        if (this.isAttacking) {
            ctx.fillStyle = '#ef4444'; // Brighter red when attacking
        }
        
        // Main body (torpedo shape)
        ctx.beginPath();
        ctx.ellipse(0, 0, size * 0.8, size * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
        
        // Shark head (pointed)
        ctx.beginPath();
        ctx.moveTo(size * 0.8, 0);
        ctx.lineTo(size * 1.2, -size * 0.1);
        ctx.lineTo(size * 1.2, size * 0.1);
        ctx.closePath();
        ctx.fill();
        
        // Dorsal fin
        ctx.fillStyle = this.getDarkerColor(this.type.color);
        ctx.beginPath();
        ctx.moveTo(-size * 0.2, 0);
        ctx.lineTo(-size * 0.1, -size * 0.5);
        ctx.lineTo(size * 0.1, -size * 0.2);
        ctx.closePath();
        ctx.fill();
        
        // Tail fin
        ctx.beginPath();
        ctx.moveTo(-size * 0.8, 0);
        ctx.lineTo(-size * 1.3, -size * 0.3);
        ctx.lineTo(-size * 1.3, size * 0.3);
        ctx.closePath();
        ctx.fill();
        
        // Eyes
        ctx.fillStyle = '#1f2937';
        ctx.beginPath();
        ctx.arc(size * 0.4, -size * 0.1, size * 0.08, 0, Math.PI * 2);
        ctx.arc(size * 0.4, size * 0.1, size * 0.08, 0, Math.PI * 2);
        ctx.fill();
        
        // Teeth (when attacking)
        if (this.isAttacking) {
            ctx.fillStyle = '#f8fafc';
            ctx.strokeStyle = '#1f2937';
            ctx.lineWidth = 1;
            for (let i = 0; i < 8; i++) {
                const toothX = size * 0.9 + (i - 4) * 3;
                const toothY = (i % 2 === 0) ? -2 : 2;
                ctx.beginPath();
                ctx.moveTo(toothX, toothY);
                ctx.lineTo(toothX + 8, toothY);
                ctx.lineTo(toothX + 4, toothY + (toothY > 0 ? 8 : -8));
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
            }
        }
    }
    
    drawKraken() {
        const size = this.size;
        
        // Draw tentacles first (behind body)
        this.tentacles.forEach(tentacle => {
            ctx.strokeStyle = this.type.color;
            if (this.bloodTimer > 0) {
                ctx.strokeStyle = '#dc2626';
            }
            ctx.lineWidth = size * 0.1;
            ctx.lineCap = 'round';
            
            ctx.beginPath();
            ctx.moveTo(0, 0);
            
            const segments = 8;
            for (let i = 1; i <= segments; i++) {
                const progress = i / segments;
                const x = Math.cos(tentacle.angle + this.angle * 0.5) * tentacle.currentLength * progress;
                const y = Math.sin(tentacle.angle + this.angle * 0.5) * tentacle.currentLength * progress;
                const wave = Math.sin(tentacle.wave + progress * Math.PI * 2) * 20 * progress;
                
                ctx.lineTo(
                    x + Math.cos(tentacle.angle + Math.PI/2) * wave,
                    y + Math.sin(tentacle.angle + Math.PI/2) * wave
                );
            }
            ctx.stroke();
            
            // Tentacle sucker
            ctx.fillStyle = this.getDarkerColor(this.type.color);
            for (let i = 2; i < segments; i += 2) {
                const progress = i / segments;
                const x = Math.cos(tentacle.angle) * tentacle.currentLength * progress;
                const y = Math.sin(tentacle.angle) * tentacle.currentLength * progress;
                ctx.beginPath();
                ctx.arc(x, y, size * 0.03, 0, Math.PI * 2);
                ctx.fill();
            }
        });
        
        // Kraken body (bulbous)
        ctx.fillStyle = this.type.color;
        if (this.bloodTimer > 0) {
            ctx.fillStyle = '#dc2626';
        }
        if (this.isAttacking) {
            ctx.fillStyle = '#8b5cf6';
        }
        
        ctx.beginPath();
        ctx.ellipse(0, 0, size * 0.6, size * 0.8, 0, 0, Math.PI * 2);
        ctx.fill();
        
        // Kraken mantle
        ctx.fillStyle = this.getDarkerColor(this.type.color);
        ctx.beginPath();
        ctx.ellipse(0, -size * 0.3, size * 0.4, size * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        
        // Eyes (large and alien)
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(-size * 0.2, -size * 0.2, size * 0.15, 0, Math.PI * 2);
        ctx.arc(size * 0.2, -size * 0.2, size * 0.15, 0, Math.PI * 2);
        ctx.fill();
        
        // Pupils
        ctx.fillStyle = '#1f2937';
        ctx.beginPath();
        ctx.arc(-size * 0.2, -size * 0.2, size * 0.08, 0, Math.PI * 2);
        ctx.arc(size * 0.2, -size * 0.2, size * 0.08, 0, Math.PI * 2);
        ctx.fill();
    }
    
    drawLeviathan() {
        const size = this.size;
        
        // Leviathan body (serpentine)
        ctx.fillStyle = this.type.color;
        if (this.bloodTimer > 0) {
            ctx.fillStyle = '#dc2626';
        }
        if (this.isAttacking) {
            ctx.fillStyle = '#10b981';
        }
        
        // Main body segments
        for (let i = 0; i < 5; i++) {
            const segmentSize = size * (1 - i * 0.1);
            const x = -i * size * 0.3;
            ctx.beginPath();
            ctx.ellipse(x, 0, segmentSize * 0.4, segmentSize * 0.6, 0, 0, Math.PI * 2);
            ctx.fill();
            
            // Scales
            ctx.fillStyle = this.getDarkerColor(this.type.color);
            for (let j = 0; j < 3; j++) {
                ctx.beginPath();
                ctx.ellipse(x, (j - 1) * segmentSize * 0.3, segmentSize * 0.1, segmentSize * 0.05, 0, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.fillStyle = this.type.color;
        }
        
        // Head
        ctx.fillStyle = this.type.color;
        if (this.isAttacking) {
            ctx.fillStyle = '#10b981';
        }
        ctx.beginPath();
        ctx.ellipse(size * 0.6, 0, size * 0.5, size * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();
        
        // Spines along back
        ctx.fillStyle = this.getDarkerColor(this.type.color);
        for (let i = 0; i < 8; i++) {
            const x = size * 0.4 - i * size * 0.2;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x - size * 0.05, -size * 0.4);
            ctx.lineTo(x + size * 0.05, -size * 0.4);
            ctx.closePath();
            ctx.fill();
        }
        
        // Eyes
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(size * 0.8, -size * 0.1, size * 0.08, 0, Math.PI * 2);
        ctx.arc(size * 0.8, size * 0.1, size * 0.08, 0, Math.PI * 2);
        ctx.fill();
        
        // Glowing effect when attacking
        if (this.isAttacking) {
            ctx.shadowColor = '#10b981';
            ctx.shadowBlur = 20;
            ctx.fillStyle = '#10b981';
            ctx.beginPath();
            ctx.arc(size * 0.8, 0, size * 0.3, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    
    drawElGranMaja() {
        const size = this.size;
        
        // El Gran Maja - Massive ancient colossal squid
        ctx.fillStyle = this.type.color;
        if (this.bloodTimer > 0) {
            ctx.fillStyle = '#ff0000'; // Bright red when damaged
        }
        if (this.isAttacking) {
            ctx.fillStyle = '#dc143c'; // Crimson when attacking
        }
        
        // Massive main body
        ctx.beginPath();
        ctx.ellipse(0, 0, size * 0.8, size * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        
        // Ancient scarred texture
        ctx.fillStyle = this.getDarkerColor(this.type.color);
        for (let i = 0; i < 8; i++) {
            const scar_x = (Math.random() - 0.5) * size * 1.2;
            const scar_y = (Math.random() - 0.5) * size * 0.8;
            ctx.beginPath();
            ctx.ellipse(scar_x, scar_y, size * 0.15, size * 0.03, Math.random() * Math.PI, 0, Math.PI * 2);
            ctx.fill();
        }
        
        // Massive tentacles (8 total like colossal squid)
        for (let i = 0; i < 8; i++) {
            const tentacle_angle = (Math.PI * 2 / 8) * i;
            const tentacle_length = size * (1.2 + Math.sin(lastTime * 0.001 + i) * 0.3);
            
            ctx.strokeStyle = this.type.color;
            if (this.bloodTimer > 0) ctx.strokeStyle = '#dc2626';
            ctx.lineWidth = size * 0.15;
            ctx.lineCap = 'round';
            
            ctx.beginPath();
            ctx.moveTo(0, 0);
            
            // Draw sinuous tentacle
            for (let j = 1; j <= 12; j++) {
                const progress = j / 12;
                const wave = Math.sin(lastTime * 0.002 + i + progress * Math.PI * 3) * 40 * progress;
                const x = Math.cos(tentacle_angle) * tentacle_length * progress + Math.cos(tentacle_angle + Math.PI/2) * wave;
                const y = Math.sin(tentacle_angle) * tentacle_length * progress + Math.sin(tentacle_angle + Math.PI/2) * wave;
                ctx.lineTo(x, y);
            }
            ctx.stroke();
            
            // Giant suckers on tentacles
            ctx.fillStyle = '#4a0000';
            for (let j = 2; j < 12; j += 2) {
                const progress = j / 12;
                const x = Math.cos(tentacle_angle) * tentacle_length * progress;
                const y = Math.sin(tentacle_angle) * tentacle_length * progress;
                ctx.beginPath();
                ctx.arc(x, y, size * 0.06, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        
        // Massive head with beak
        ctx.fillStyle = this.type.color;
        if (this.isAttacking) ctx.fillStyle = '#8b0000';
        ctx.beginPath();
        ctx.ellipse(size * 0.6, 0, size * 0.4, size * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();
        
        // Giant eyes (like real colossal squid - largest eyes in animal kingdom)
        ctx.fillStyle = '#ff4500';
        ctx.beginPath();
        ctx.arc(-size * 0.3, -size * 0.2, size * 0.2, 0, Math.PI * 2);
        ctx.arc(size * 0.3, -size * 0.2, size * 0.2, 0, Math.PI * 2);
        ctx.fill();
        
        // Glowing red pupils
        ctx.fillStyle = '#ff0000';
        ctx.beginPath();
        ctx.arc(-size * 0.3, -size * 0.2, size * 0.1, 0, Math.PI * 2);
        ctx.arc(size * 0.3, -size * 0.2, size * 0.1, 0, Math.PI * 2);
        ctx.fill();
        
        // Terrifying beak
        if (this.isAttacking) {
            ctx.fillStyle = '#1a1a1a';
            ctx.beginPath();
            ctx.moveTo(size * 0.8, -size * 0.1);
            ctx.lineTo(size * 1.1, 0);
            ctx.lineTo(size * 0.8, size * 0.1);
            ctx.closePath();
            ctx.fill();
        }
        
        // Legendary aura when attacking
        if (this.isAttacking) {
            ctx.shadowColor = '#8b0000';
            ctx.shadowBlur = 30;
            ctx.strokeStyle = '#ff4500';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(0, 0, size * 1.2, 0, Math.PI * 2);
            ctx.stroke();
        }
    }
    
    drawBloop() {
        const size = this.size;
        
        // The Bloop - Ultra-mysterious deep-sea leviathan
        ctx.fillStyle = this.type.color;
        if (this.bloodTimer > 0) {
            ctx.fillStyle = '#800080'; // Purple when damaged
        }
        if (this.isAttacking) {
            ctx.fillStyle = '#4b0082'; // Indigo when attacking
        }
        
        // Massive elongated body (like real Bloop sound suggests)
        for (let i = 0; i < 7; i++) {
            const segmentSize = size * (1 - i * 0.08);
            const x = -i * size * 0.4;
            const wave = Math.sin(lastTime * 0.001 + i * 0.5) * 10;
            
            ctx.beginPath();
            ctx.ellipse(x, wave, segmentSize * 0.5, segmentSize * 0.8, 0, 0, Math.PI * 2);
            ctx.fill();
            
            // Bio-luminescent spots
            ctx.fillStyle = '#00ffff';
            for (let j = 0; j < 4; j++) {
                const spot_angle = (Math.PI * 2 / 4) * j;
                const spot_x = x + Math.cos(spot_angle) * segmentSize * 0.3;
                const spot_y = wave + Math.sin(spot_angle) * segmentSize * 0.4;
                const glow = 0.5 + Math.sin(lastTime * 0.003 + i + j) * 0.3;
                
                ctx.save();
                ctx.globalAlpha = glow;
                ctx.shadowColor = '#00ffff';
                ctx.shadowBlur = 15;
                ctx.beginPath();
                ctx.arc(spot_x, spot_y, size * 0.04, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
            ctx.fillStyle = this.type.color;
        }
        
        // Massive head with unknown anatomy
        ctx.fillStyle = this.type.color;
        if (this.isAttacking) ctx.fillStyle = '#2d1b69';
        ctx.beginPath();
        ctx.ellipse(size * 0.8, 0, size * 0.6, size * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
        
        // Mysterious appendages
        for (let i = 0; i < 6; i++) {
            const appendage_angle = (Math.PI * 2 / 6) * i;
            const appendage_length = size * (0.8 + Math.sin(lastTime * 0.0015 + i) * 0.4);
            
            ctx.strokeStyle = this.type.color;
            if (this.bloodTimer > 0) ctx.strokeStyle = '#800080';
            ctx.lineWidth = size * 0.08;
            ctx.lineCap = 'round';
            
            ctx.beginPath();
            ctx.moveTo(size * 0.3, 0);
            
            // Organic flowing movement
            for (let j = 1; j <= 10; j++) {
                const progress = j / 10;
                const wave1 = Math.sin(lastTime * 0.002 + i + progress * Math.PI * 2) * 25;
                const wave2 = Math.cos(lastTime * 0.0025 + i * 2 + progress * Math.PI) * 15;
                const x = Math.cos(appendage_angle) * appendage_length * progress + wave1;
                const y = Math.sin(appendage_angle) * appendage_length * progress + wave2;
                ctx.lineTo(x, y);
            }
            ctx.stroke();
        }
        
        // Unknown alien-like sensory organs
        ctx.fillStyle = '#00ff7f';
        for (let i = 0; i < 3; i++) {
            const organ_angle = (Math.PI * 2 / 3) * i;
            const pulsation = 0.7 + Math.sin(lastTime * 0.004 + i) * 0.3;
            
            ctx.save();
            ctx.globalAlpha = pulsation;
            ctx.shadowColor = '#00ff7f';
            ctx.shadowBlur = 20;
            ctx.beginPath();
            ctx.arc(
                size * 0.9 + Math.cos(organ_angle) * size * 0.3, 
                Math.sin(organ_angle) * size * 0.3, 
                size * 0.08 * pulsation, 0, Math.PI * 2
            );
            ctx.fill();
            ctx.restore();
        }
        
        // Otherworldly glow effect when attacking
        if (this.isAttacking) {
            ctx.shadowColor = '#2d1b69';
            ctx.shadowBlur = 40;
            ctx.fillStyle = 'rgba(45, 27, 105, 0.3)';
            ctx.beginPath();
            ctx.arc(0, 0, size * 1.5, 0, Math.PI * 2);
            ctx.fill();
            
            // Sonic boom visualization
            for (let i = 0; i < 5; i++) {
                ctx.strokeStyle = `rgba(0, 255, 255, ${0.8 - i * 0.15})`;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(0, 0, size * (0.8 + i * 0.3), 0, Math.PI * 2);
                ctx.stroke();
            }
        }
    }
    
    getDarkerColor(color) {
        // Enhanced color darkening for all monster types
        const colors = {
            '#64748b': '#475569',
            '#7c3aed': '#5b21b6',
            '#059669': '#047857',
            '#8B0000': '#4a0000', // El Gran Maja
            '#2D1B69': '#1a103f'  // Bloop
        };
        return colors[color] || '#374151';
    }
    
    drawHealthBar() {
        if (this.health >= this.maxHealth) return;
        
        const barWidth = this.size * this.depth;
        const barHeight = 4 * this.depth;
        const x = this.x - barWidth / 2;
        const y = this.y - this.size * this.depth - 10;
        
        // Background
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(x, y, barWidth, barHeight);
        
        // Health
        ctx.fillStyle = '#ef4444';
        const healthWidth = (this.health / this.maxHealth) * barWidth;
        ctx.fillRect(x, y, healthWidth, barHeight);
        
        // Border
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, barWidth, barHeight);
    }
}

// Bullet class
class Bullet {
    constructor(x, y, targetX, targetY) {
        this.x = x;
        this.y = y;
        this.startX = x;
        this.startY = y;
        this.targetX = targetX;
        this.targetY = targetY;
        
        const distance = Math.sqrt(Math.pow(targetX - x, 2) + Math.pow(targetY - y, 2));
        const speed = 800; // pixels per second
        
        this.velocityX = (targetX - x) / distance * speed;
        this.velocityY = (targetY - y) / distance * speed;
        this.lifetime = 1000; // 1 second
        this.trail = [];
    }
    
    update(deltaTime) {
        // Store trail
        this.trail.push({ x: this.x, y: this.y, life: 100 });
        if (this.trail.length > 8) {
            this.trail.shift();
        }
        
        // Update trail
        this.trail.forEach(point => point.life -= deltaTime * 0.5);
        this.trail = this.trail.filter(point => point.life > 0);
        
        // Move bullet
        this.x += this.velocityX * deltaTime / 1000;
        this.y += this.velocityY * deltaTime / 1000;
        
        this.lifetime -= deltaTime;
        
        return this.lifetime > 0;
    }
    
    draw() {
        // Draw trail
        this.trail.forEach((point, index) => {
            const alpha = point.life / 100;
            ctx.save();
            ctx.globalAlpha = alpha * 0.6;
            ctx.fillStyle = '#fbbf24';
            ctx.beginPath();
            ctx.arc(point.x, point.y, (index + 1) * 0.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        });
        
        // Draw bullet
        ctx.fillStyle = '#fbbf24';
        ctx.shadowColor = '#f59e0b';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(this.x, this.y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
    }
}

// Particle class for visual effects
class Particle {
    constructor(x, y, color, size = 3, velocity = null) {
        this.x = x;
        this.y = y;
        this.color = color;
        this.size = size;
        this.life = 100;
        this.maxLife = 100;
        
        if (velocity) {
            this.velocityX = velocity.x;
            this.velocityY = velocity.y;
        } else {
            this.velocityX = (Math.random() - 0.5) * 200;
            this.velocityY = (Math.random() - 0.5) * 200;
        }
    }
    
    update(deltaTime) {
        this.x += this.velocityX * deltaTime / 1000;
        this.y += this.velocityY * deltaTime / 1000;
        this.life -= deltaTime * 0.1;
        
        // Gravity for some particles
        this.velocityY += 100 * deltaTime / 1000;
        
        return this.life > 0;
    }
    
    draw() {
        const alpha = this.life / this.maxLife;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = this.color;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size * alpha, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    }
}

// Create particle explosion
function createParticleExplosion(x, y, color, count) {
    for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 / count) * i + Math.random() * 0.5;
        const speed = 100 + Math.random() * 200;
        const velocity = {
            x: Math.cos(angle) * speed,
            y: Math.sin(angle) * speed
        };
        particles.push(new Particle(x, y, color, 2 + Math.random() * 4, velocity));
    }
}

// Create blood effect
function createBloodEffect(x, y) {
    for (let i = 0; i < 8; i++) {
        const velocity = {
            x: (Math.random() - 0.5) * 100,
            y: (Math.random() - 0.5) * 100
        };
        bloodEffects.push(new Particle(x, y, '#dc2626', 1 + Math.random() * 3, velocity));
    }
}

// Create muzzle flash
function createMuzzleFlash(x, y) {
    const flash = document.createElement('div');
    flash.className = 'muzzle-flash';
    flash.style.left = (x - 25) + 'px';
    flash.style.top = (y - 25) + 'px';
    document.body.appendChild(flash);
    
    setTimeout(() => {
        document.body.removeChild(flash);
    }, 100);
}

// Create hit marker
function createHitMarker(x, y, damage) {
    const marker = document.createElement('div');
    marker.className = 'hit-marker';
    marker.textContent = '-' + damage;
    marker.style.left = x + 'px';
    marker.style.top = y + 'px';
    document.body.appendChild(marker);
    
    setTimeout(() => {
        document.body.removeChild(marker);
    }, 500);
}

// Spawn monsters for current wave
function spawnWaveMonsters() {
    const monstersToSpawn = Math.min(3 + wave, 8); // Max 8 monsters
    
    // First spawn legendary boss monsters if conditions are met
    let bossSpawned = false;
    
    // El Gran Maja appears starting at wave 7 (10% chance)
    if (wave >= 7 && Math.random() < 0.1) {
        spawnBossMonster(MONSTER_TYPES.EL_GRAN_MAJA);
        bossSpawned = true;
    }
    
    // The Bloop appears starting at wave 10 (5% chance, ultra rare)
    if (wave >= 10 && Math.random() < 0.05) {
        spawnBossMonster(MONSTER_TYPES.BLOOP);
        bossSpawned = true;
    }
    
    // Spawn regular monsters
    const regularMonstersToSpawn = bossSpawned ? monstersToSpawn - 1 : monstersToSpawn;
    
    for (let i = 0; i < regularMonstersToSpawn; i++) {
        // Choose monster type based on wave
        let type;
        if (wave <= 2) {
            type = MONSTER_TYPES.SHARK;
        } else if (wave <= 5) {
            type = Math.random() < 0.7 ? MONSTER_TYPES.SHARK : MONSTER_TYPES.KRAKEN;
        } else if (wave <= 8) {
            const rand = Math.random();
            if (rand < 0.4) type = MONSTER_TYPES.SHARK;
            else if (rand < 0.7) type = MONSTER_TYPES.KRAKEN;
            else type = MONSTER_TYPES.LEVIATHAN;
        } else {
            // Higher waves have more variety and stronger monsters
            const rand = Math.random();
            if (rand < 0.3) type = MONSTER_TYPES.SHARK;
            else if (rand < 0.55) type = MONSTER_TYPES.KRAKEN;
            else if (rand < 0.85) type = MONSTER_TYPES.LEVIATHAN;
            else if (rand < 0.95) type = MONSTER_TYPES.EL_GRAN_MAJA; // Rare spawn
            else type = MONSTER_TYPES.BLOOP; // Ultra-rare spawn
        }
        
        spawnRegularMonster(type);
    }
}

// Spawn a boss monster with special entrance
function spawnBossMonster(type) {
    // Boss monsters spawn from the deep (bottom center)
    const x = canvas.width / 2 + (Math.random() - 0.5) * 200;
    const y = canvas.height + type.size;
    
    const boss = new SeaMonster(x, y, type);
    monsters.push(boss);
    
    // Create dramatic entrance effect
    createParticleExplosion(x, y - 50, type.color, 25);
    cameraShake.intensity = 15;
    
    // Special boss entrance sound
    if (type === MONSTER_TYPES.EL_GRAN_MAJA) {
        playSound(80, 1.0, 'sawtooth', 0.8); // Deep ominous rumble
        setTimeout(() => playSound(60, 0.5, 'sawtooth', 0.6), 200);
    } else if (type === MONSTER_TYPES.BLOOP) {
        // The famous Bloop sound pattern
        playSound(50, 1.5, 'sine', 0.9); // Ultra-low frequency like the real Bloop
        setTimeout(() => playSound(40, 1.0, 'sine', 0.7), 300);
        setTimeout(() => playSound(35, 0.8, 'sine', 0.5), 600);
    }
    
    console.log(`💀 LEGENDARY BOSS APPEARED: ${type.name}! 💀`);
}

// Spawn a regular monster at random edge
function spawnRegularMonster(type) {
    const edge = Math.floor(Math.random() * 4);
    let x, y;
    
    switch (edge) {
        case 0: // Top
            x = Math.random() * canvas.width;
            y = -type.size;
            break;
        case 1: // Right
            x = canvas.width + type.size;
            y = Math.random() * canvas.height;
            break;
        case 2: // Bottom
            x = Math.random() * canvas.width;
            y = canvas.height + type.size;
            break;
        case 3: // Left
            x = -type.size;
            y = Math.random() * canvas.height;
            break;
    }
    
    monsters.push(new SeaMonster(x, y, type));
}

// Take damage
function takeDamage(damage) {
    health -= damage;
    health = Math.max(0, health);
    updateHealth();
    
    // Show damage indicator
    document.getElementById('damageIndicator').classList.add('show');
    setTimeout(() => {
        document.getElementById('damageIndicator').classList.remove('show');
    }, 300);
    
    if (health <= 0) {
        gameOver();
    }
}

// Reload weapon
function reload() {
    if (isReloading || ammo >= maxAmmo) return;
    
    isReloading = true;
    reloadTime = 2000; // 2 seconds
    playReloadSound();
    
    setTimeout(() => {
        ammo = maxAmmo;
        isReloading = false;
        updateAmmo();
    }, reloadTime);
}

// Shoot bullet
function shoot(targetX, targetY) {
    if (ammo <= 0 || isReloading) return;
    
    ammo--;
    updateAmmo();
    
    // Create bullet from center of screen
    const startX = canvas.width / 2;
    const startY = canvas.height / 2;
    
    bullets.push(new Bullet(startX, startY, targetX, targetY));
    
    // Create muzzle flash
    createMuzzleFlash(startX, startY);
    
    playShootSound();
    
    // Small camera shake
    cameraShake.intensity = 3;
}

// Check bullet collisions
function checkBulletCollisions() {
    bullets.forEach((bullet, bulletIndex) => {
        monsters.forEach((monster, monsterIndex) => {
            const distance = Math.sqrt(
                Math.pow(bullet.x - monster.x, 2) + 
                Math.pow(bullet.y - monster.y, 2)
            );
            
            if (distance < monster.size * monster.depth * 0.6) {
                // Hit!
                const hit = monster.takeDamage(1);
                
                // Remove bullet
                bullets.splice(bulletIndex, 1);
                
                // Create hit marker
                createHitMarker(monster.x, monster.y, 1);
                
                if (hit) {
                    // Monster died, remove it
                    monsters.splice(monsterIndex, 1);
                }
                
                return; // Exit early to avoid multiple hits from same bullet
            }
        });
    });
}

// Update camera shake
function updateCameraShake(deltaTime) {
    if (cameraShake.intensity > 0) {
        cameraShake.x = (Math.random() - 0.5) * cameraShake.intensity;
        cameraShake.y = (Math.random() - 0.5) * cameraShake.intensity;
        cameraShake.intensity *= 0.9; // Decay
        
        if (cameraShake.intensity < 0.1) {
            cameraShake.intensity = 0;
            cameraShake.x = 0;
            cameraShake.y = 0;
        }
    }
}

// Update radar
function updateRadar() {
    const radarDots = document.getElementById('radarDots');
    radarDots.innerHTML = '';
    
    monsters.forEach(monster => {
        const dot = document.createElement('div');
        dot.style.position = 'absolute';
        dot.style.width = '3px';
        dot.style.height = '3px';
        dot.style.background = '#10b981';
        dot.style.borderRadius = '50%';
        dot.style.boxShadow = '0 0 5px #10b981';
        
        // Convert world position to radar position
        const radarX = (monster.x / canvas.width) * 74 + 3; // 74px = 80px - 6px border
        const radarY = (monster.y / canvas.height) * 74 + 3;
        
        dot.style.left = radarX + 'px';
        dot.style.top = radarY + 'px';
        
        radarDots.appendChild(dot);
    });
}

// Generate realistic bubbles
function generateBubbles() {
    const bubbleContainer = document.getElementById('bubbleContainer');
    
    // Create bubbles periodically
    if (Math.random() < 0.15) {
        const bubble = document.createElement('div');
        bubble.className = 'bubble';
        
        const size = 3 + Math.random() * 8; // 3-11px bubbles
        const drift = (Math.random() - 0.5) * 100; // Side drift
        const duration = 4 + Math.random() * 6; // 4-10 second rise time
        
        bubble.style.width = size + 'px';
        bubble.style.height = size + 'px';
        bubble.style.left = Math.random() * 100 + '%';
        bubble.style.setProperty('--bubble-drift', drift + 'px');
        bubble.style.animationDuration = duration + 's';
        
        bubbleContainer.appendChild(bubble);
        
        // Remove bubble after animation
        setTimeout(() => {
            if (bubble.parentNode) {
                bubble.parentNode.removeChild(bubble);
            }
        }, duration * 1000);
    }
}

// Draw realistic underwater scene
function drawUnderwaterScene() {
    // Deep water gradient background
    const gradient = ctx.createRadialGradient(
        canvas.width / 2, canvas.height * 0.3, 0,
        canvas.width / 2, canvas.height / 2, Math.max(canvas.width, canvas.height) * 0.8
    );
    gradient.addColorStop(0, '#0f4c75');  // Lighter blue at surface light
    gradient.addColorStop(0.3, '#0e3a5f'); 
    gradient.addColorStop(0.7, '#0a2847');  // Darker at depth
    gradient.addColorStop(1, '#051622');    // Very dark at bottom
    
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    // Realistic caustic light patterns (sunlight through water)
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    
    // Multiple layers of caustics for realism
    for (let layer = 0; layer < 4; layer++) {
        ctx.globalAlpha = 0.08 - (layer * 0.015);
        ctx.strokeStyle = `hsl(${190 + layer * 10}, 70%, ${60 + layer * 10}%)`;
        ctx.lineWidth = 1 + layer * 0.5;
        
        ctx.beginPath();
        const waveOffset = lastTime * (0.001 + layer * 0.0005) + layer * 1.5;
        const frequency = 0.008 + layer * 0.002;
        const amplitude = 25 - layer * 3;
        
        for (let x = 0; x <= canvas.width; x += 15 - layer) {
            const y1 = canvas.height * (0.1 + layer * 0.15) + 
                      Math.sin((x * frequency) + waveOffset) * amplitude +
                      Math.sin((x * frequency * 2.3) + waveOffset * 1.7) * (amplitude * 0.4);
            
            const y2 = y1 + 40 + Math.sin((x * frequency * 0.7) + waveOffset * 0.8) * 20;
            
            if (x === 0) {
                ctx.moveTo(x, y1);
            } else {
                ctx.lineTo(x, y1);
            }
        }
        ctx.stroke();
        
        // Secondary caustic lines
        ctx.beginPath();
        for (let x = 0; x <= canvas.width; x += 20 - layer) {
            const y = canvas.height * (0.25 + layer * 0.1) + 
                     Math.sin((x * frequency * 1.4) + waveOffset * 1.2) * (amplitude * 0.7) +
                     Math.sin((x * frequency * 3.1) + waveOffset * 0.6) * (amplitude * 0.2);
            
            if (x === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }
        ctx.stroke();
    }
    
    ctx.restore();
    
    // Floating marine particles (plankton, debris, sediment)
    ctx.save();
    for (let i = 0; i < 35; i++) {
        const particleTime = lastTime * 0.0008 + i * 0.5;
        const x = (Math.sin(particleTime) * 60 + Math.cos(particleTime * 0.7) * 30) + 
                  ((i * canvas.width / 35) % canvas.width);
        const y = (Math.cos(particleTime * 1.3) * 40 + Math.sin(particleTime * 0.5) * 20) + 
                  ((i * canvas.height / 35) % canvas.height);
        
        const size = Math.max(0.2, 0.5 + Math.sin(lastTime * 0.003 + i) * 0.3);
        const opacity = 0.15 + Math.sin(lastTime * 0.002 + i * 2) * 0.1;
        
        // Different types of particles
        if (i % 3 === 0) {
            // Plankton - slightly glowing
            ctx.fillStyle = `rgba(180, 220, 255, ${opacity})`;
            ctx.shadowColor = 'rgba(180, 220, 255, 0.3)';
            ctx.shadowBlur = 2;
        } else if (i % 3 === 1) {
            // Debris - darker
            ctx.fillStyle = `rgba(120, 150, 180, ${opacity * 0.8})`;
            ctx.shadowBlur = 0;
        } else {
            // Sediment - earthy
            ctx.fillStyle = `rgba(160, 140, 120, ${opacity * 0.6})`;
            ctx.shadowBlur = 0;
        }
        
        ctx.beginPath();
        ctx.arc(x % canvas.width, y % canvas.height, size, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();
    
    // Add depth fog effect
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = 'rgba(5, 22, 34, 0.4)';
    ctx.fillRect(0, canvas.height * 0.7, canvas.width, canvas.height * 0.3);
    ctx.restore();
    
    // Generate bubbles
    generateBubbles();
}

// Draw HUD elements
function drawHUD() {
    // Weapon sight (center crosshair is in CSS)
    
    // Ammo counter
    ctx.fillStyle = '#fbbf24';
    ctx.font = '20px Orbitron';
    ctx.textAlign = 'right';
    ctx.fillText(`AMMO: ${ammo}`, canvas.width - 20, 30);
    
    if (isReloading) {
        ctx.fillStyle = '#ef4444';
        ctx.fillText('RELOADING...', canvas.width - 20, 55);
    }
    
    // Wave timer
    const timeLeft = Math.max(0, waveDuration - waveTimer) / 1000;
    ctx.fillStyle = '#10b981';
    ctx.textAlign = 'left';
    ctx.fillText(`TIME: ${timeLeft.toFixed(1)}s`, 20, 30);
    
    // Monster count
    ctx.fillText(`MONSTERS: ${monsters.length}`, 20, 55);
}

// Update game logic
function update(deltaTime) {
    if (gameState !== 'playing') return;
    
    // Update wave timer
    waveTimer += deltaTime;
    
    // Update monsters
    monsters.forEach(monster => monster.update(deltaTime));
    
    // Update bullets
    bullets = bullets.filter(bullet => bullet.update(deltaTime));
    
    // Update particles
    particles = particles.filter(particle => particle.update(deltaTime));
    bloodEffects = bloodEffects.filter(particle => particle.update(deltaTime));
    
    // Check collisions
    checkBulletCollisions();
    
    // Update camera shake
    updateCameraShake(deltaTime);
    
    // Update radar
    updateRadar();
    
    // Check wave completion
    if (monsters.length === 0 || waveTimer >= waveDuration) {
        waveComplete();
    }
}

// Render game
function render() {
    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    if (gameState === 'menu') {
        drawUnderwaterScene();
        
        // Menu text
        ctx.fillStyle = '#38bdf8';
        ctx.font = '48px Orbitron';
        ctx.textAlign = 'center';
        ctx.shadowColor = '#0891b2';
        ctx.shadowBlur = 20;
        ctx.fillText('READY TO HUNT?', canvas.width/2, canvas.height/2 - 50);
        
        ctx.font = '24px Roboto';
        ctx.shadowBlur = 10;
        ctx.fillStyle = '#f1f5f9';
        ctx.fillText('Click Start Hunt to begin your underwater adventure!', canvas.width/2, canvas.height/2 + 20);
        
        ctx.shadowBlur = 0;
        return;
    }
    
    // Draw underwater scene
    drawUnderwaterScene();
    
    // Draw game objects
    bloodEffects.forEach(particle => particle.draw());
    monsters.forEach(monster => monster.draw());
    bullets.forEach(bullet => bullet.draw());
    particles.forEach(particle => particle.draw());
    
    // Draw HUD
    drawHUD();
    
    // Draw pause overlay
    if (gameState === 'paused') {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        
        ctx.fillStyle = '#38bdf8';
        ctx.font = '48px Orbitron';
        ctx.textAlign = 'center';
        ctx.shadowColor = '#0891b2';
        ctx.shadowBlur = 20;
        ctx.fillText('PAUSED', canvas.width/2, canvas.height/2);
        ctx.shadowBlur = 0;
    }
}

// Game loop
function gameLoop(timestamp) {
    const deltaTime = timestamp - lastTime;
    lastTime = timestamp;
    
    update(deltaTime);
    render();
    
    animationId = requestAnimationFrame(gameLoop);
}

// Start game
function startGame() {
    initAudio();
    
    gameState = 'playing';
    score = 0;
    health = 100;
    ammo = maxAmmo;
    wave = 1;
    isReloading = false;
    waveTimer = 0;
    
    // Clear arrays
    monsters = [];
    bullets = [];
    particles = [];
    bloodEffects = [];
    
    updateScore();
    updateHealth();
    updateAmmo();
    updateWave();
    
    // Spawn first wave
    spawnWaveMonsters();
    
    if (animationId) {
        cancelAnimationFrame(animationId);
    }
    animationId = requestAnimationFrame(gameLoop);
}

// Pause game
function pauseGame() {
    if (gameState === 'playing') {
        gameState = 'paused';
    } else if (gameState === 'paused') {
        gameState = 'playing';
    }
}

// Wave complete
function waveComplete() {
    gameState = 'waveComplete';
    wave++;
    waveTimer = 0;
    
    // Bonus health
    health = Math.min(100, health + 20);
    updateHealth();
    
    // Bonus ammo
    ammo = maxAmmo;
    updateAmmo();
    
    updateWave();
    playWaveCompleteSound();
    
    document.getElementById('waveCompleteScreen').classList.add('show');
    
    setTimeout(() => {
        document.getElementById('waveCompleteScreen').classList.remove('show');
        gameState = 'playing';
        spawnWaveMonsters();
    }, 3000);
}

// Game over
function gameOver() {
    gameState = 'gameOver';
    
    document.getElementById('finalScore').textContent = score;
    document.getElementById('finalWave').textContent = wave - 1;
    document.getElementById('gameOverScreen').classList.add('show');
    
    if (animationId) {
        cancelAnimationFrame(animationId);
    }
}

// Reset game
function resetGame() {
    gameState = 'menu';
    
    if (animationId) {
        cancelAnimationFrame(animationId);
    }
    
    // Hide screens
    document.getElementById('gameOverScreen').classList.remove('show');
    document.getElementById('waveCompleteScreen').classList.remove('show');
    
    animationId = requestAnimationFrame(gameLoop);
}

// Update UI functions
function updateScore() {
    document.getElementById('score').textContent = score;
}

function updateHealth() {
    document.getElementById('health').textContent = health;
}

function updateAmmo() {
    document.getElementById('ammo').textContent = ammo;
}

function updateWave() {
    document.getElementById('wave').textContent = wave;
}

// Event listeners
canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    mouseX = e.clientX - rect.left;
    mouseY = e.clientY - rect.top;
});

canvas.addEventListener('click', (e) => {
    if (gameState !== 'playing') return;
    
    const rect = canvas.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    
    shoot(clickX, clickY);
});

// Button event listeners
document.getElementById('startBtn').addEventListener('click', startGame);
document.getElementById('pauseBtn').addEventListener('click', pauseGame);
document.getElementById('reloadBtn').addEventListener('click', reload);
document.getElementById('restartBtn').addEventListener('click', () => {
    document.getElementById('gameOverScreen').classList.remove('show');
    startGame();
});

// Keyboard controls
document.addEventListener('keydown', (e) => {
    switch(e.code) {
        case 'Space':
            e.preventDefault();
            if (gameState === 'playing') reload();
            break;
        case 'KeyP':
            e.preventDefault();
            pauseGame();
            break;
        case 'KeyR':
            e.preventDefault();
            if (gameState === 'playing') reload();
            break;
    }
});

// Prevent right-click context menu on canvas
canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
});

// Initialize game
window.addEventListener('load', () => {
    resetGame();
});

// Handle window resize
window.addEventListener('resize', () => {
    // Update mouse position scaling if needed
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
});
