/**
 * ============================================
 * 3D Scroll Animation Engine
 * ============================================
 * 
 * A premium, Apple-style scroll-driven animation using
 * image sequences for a cinematic 3D experience.
 * 
 * Key Features:
 * - Canvas-based rendering for performance
 * - Progressive loading with intelligent prefetching
 * - Scroll-to-frame mapping with easing
 * - Subtle 3D depth effects
 * - Mobile-optimized touch handling
 * 
 * Performance Decisions:
 * - Uses requestAnimationFrame for 60fps rendering
 * - Limits concurrent image loads to prevent network saturation
 * - Caches frames in memory with size limits
 * - Uses passive event listeners for scroll performance
 */

(function() {
    'use strict';

    // ============================================
    // Configuration
    // ============================================
    
    const CONFIG = {
        // Frame loading
        FRAMES_DIR: 'frames/',
        INITIAL_LOAD_COUNT: 15,        // Frames to load before showing
        PREFETCH_AHEAD: 20,            // Frames to prefetch ahead of current
        PREFETCH_BEHIND: 10,           // Frames to keep cached behind
        MAX_CONCURRENT_LOADS: 6,       // Max parallel image loads
        MAX_CACHED_FRAMES: 80,         // Max frames to keep in memory
        
        // Scroll behavior
        SCROLL_MULTIPLIER: 1.5,        // Adjusts animation speed vs scroll distance
        EASING_INTENSITY: 0.15,        // Lerp factor for smooth frame transitions
        
        // 3D Effects
        DEPTH_SCALE_FACTOR: 0.015,     // Scale change based on scroll velocity
        DEPTH_ROTATE_FACTOR: 0.3,      // Rotation based on scroll velocity
        MAX_SCALE: 1.08,
        MIN_SCALE: 0.95,
        
        // Mobile optimizations
        MOBILE_PREFETCH_AHEAD: 10,     // Reduced prefetch on mobile
        MOBILE_MAX_CACHED: 40,         // Reduced cache on mobile
    };

    // ============================================
    // State
    // ============================================
    
    const state = {
        frames: [],                    // Sorted frame filenames
        loadedImages: new Map(),       // frame index -> Image object
        loadingFrames: new Set(),      // Currently loading frame indices
        totalFrames: 0,
        loadedCount: 0,
        
        currentFrame: 0,               // Current displayed frame index
        targetFrame: 0,                // Target frame based on scroll
        previousFrame: 0,              // Previous frame for velocity calc
        
        scrollY: 0,
        maxScroll: 0,
        
        isInitialized: false,
        isLoading: true,
        isMobile: false,
        
        animationId: null,
        lastScrollTime: 0,
    };

    // ============================================
    // DOM Elements
    // ============================================
    
    const elements = {
        loader: null,
        loaderPercentage: null,
        canvas: null,
        ctx: null,
        scrollSpacer: null,
        scrollIndicator: null,
        progressBar: null,
        progressFill: null,
    };

    // ============================================
    // Initialization
    // ============================================
    
    function init() {
        // Cache DOM elements
        elements.loader = document.getElementById('loader');
        elements.loaderPercentage = document.querySelector('.loader-percentage');
        elements.canvas = document.getElementById('animation-canvas');
        elements.ctx = elements.canvas.getContext('2d');
        elements.scrollSpacer = document.getElementById('scroll-spacer');
        elements.scrollIndicator = document.getElementById('scroll-indicator');
        elements.progressBar = document.getElementById('progress-bar');
        elements.progressFill = document.getElementById('progress-fill');
        
        // Detect mobile
        state.isMobile = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
        
        // Adjust config for mobile
        if (state.isMobile) {
            CONFIG.PREFETCH_AHEAD = CONFIG.MOBILE_PREFETCH_AHEAD;
            CONFIG.MAX_CACHED_FRAMES = CONFIG.MOBILE_MAX_CACHED;
        }
        
        // Start loading frames
        loadFrameList();
    }

    // ============================================
    // Frame Loading
    // ============================================
    
    /**
     * Fetch the list of frames from the directory.
     * Parses the timestamp-based filenames and sorts them chronologically.
     */
    async function loadFrameList() {
        try {
            // Fetch directory listing
            // For production, you'd typically have an API endpoint or manifest
            // Here we'll fetch index and parse, or use a known pattern
            const response = await fetch(CONFIG.FRAMES_DIR);
            const html = await response.text();
            
            // Parse frame filenames from directory listing
            const framePattern = /frame_[\d:]+_\d+f\.jpeg/g;
            const matches = html.match(framePattern) || [];
            
            if (matches.length === 0) {
                // Fallback: Try to detect frames by probing
                await detectFramesByProbing();
                return;
            }
            
            // Remove duplicates and sort
            state.frames = sortFrames([...new Set(matches)]);
            state.totalFrames = state.frames.length;
            
            console.log(`Found ${state.totalFrames} frames`);
            
            // Set up scroll space based on frame count
            setupScrollSpace();
            
            // Start loading initial frames
            await loadInitialFrames();
            
        } catch (error) {
            console.warn('Directory listing failed, trying probe method:', error);
            await detectFramesByProbing();
        }
    }

    /**
     * Fallback: Detect frames by probing known patterns.
     * Uses the timestamp format found in the frames directory.
     */
    async function detectFramesByProbing() {
        const detectedFrames = [];
        
        // Known frame patterns based on analysis
        // Format: frame_M:SS_Ff.jpeg where M=minutes, SS=seconds, F=frame
        const timeRanges = [
            { min: 0, sec: 0, frames: [0, 5, 10, 13, 17, 19, 22] },
            { min: 0, sec: 1, frames: [5, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23] },
            { min: 0, sec: 2, frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23] },
            { min: 0, sec: 3, frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23] },
            { min: 0, sec: 4, frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23] },
            { min: 0, sec: 5, frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 19, 20, 21, 22, 23] },
            { min: 0, sec: 6, frames: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 19] },
            { min: 0, sec: 7, frames: [9, 10, 11, 12, 13, 14, 15, 16, 17, 18] },
        ];
        
        // Build frame list from known patterns
        for (const range of timeRanges) {
            for (const frame of range.frames) {
                const filename = `frame_0:0${range.sec}_${frame}f.jpeg`;
                detectedFrames.push(filename);
            }
        }
        
        // Verify first few frames exist
        const testFrames = detectedFrames.slice(0, 3);
        const verified = await Promise.all(
            testFrames.map(f => verifyFrameExists(f))
        );
        
        if (verified.every(v => v)) {
            state.frames = sortFrames(detectedFrames);
            state.totalFrames = state.frames.length;
            console.log(`Detected ${state.totalFrames} frames via probing`);
            setupScrollSpace();
            await loadInitialFrames();
        } else {
            console.error('Could not detect frames');
            showError('Unable to load animation frames');
        }
    }

    /**
     * Verify a frame file exists.
     */
    async function verifyFrameExists(filename) {
        return new Promise(resolve => {
            const img = new Image();
            img.onload = () => resolve(true);
            img.onerror = () => resolve(false);
            img.src = CONFIG.FRAMES_DIR + filename;
        });
    }

    /**
     * Sort frames by their timestamp.
     * Format: frame_M:SS_Ff.jpeg
     */
    function sortFrames(frames) {
        return frames.sort((a, b) => {
            const parseFrame = (f) => {
                const match = f.match(/frame_(\d+):(\d+)_(\d+)f/);
                if (!match) return 0;
                const [, min, sec, frame] = match.map(Number);
                return min * 60 * 24 + sec * 24 + frame;
            };
            return parseFrame(a) - parseFrame(b);
        });
    }

    /**
     * Load initial frames to start the animation.
     */
    async function loadInitialFrames() {
        const initialCount = Math.min(CONFIG.INITIAL_LOAD_COUNT, state.totalFrames);
        const promises = [];
        
        for (let i = 0; i < initialCount; i++) {
            promises.push(loadFrame(i));
        }
        
        await Promise.all(promises);
        
        // Initialize successful
        state.isInitialized = true;
        state.isLoading = false;
        
        // Set up canvas
        setupCanvas();
        
        // Render first frame
        renderFrame(0);
        
        // Hide loader
        hideLoader();
        
        // Set up event listeners
        setupEventListeners();
        
        // Start animation loop
        startAnimationLoop();
        
        // Continue loading remaining frames in background
        prefetchFrames(0);
    }

    /**
     * Load a single frame image.
     */
    function loadFrame(index) {
        return new Promise((resolve, reject) => {
            if (index < 0 || index >= state.totalFrames) {
                resolve(null);
                return;
            }
            
            // Already loaded
            if (state.loadedImages.has(index)) {
                resolve(state.loadedImages.get(index));
                return;
            }
            
            // Already loading
            if (state.loadingFrames.has(index)) {
                resolve(null);
                return;
            }
            
            state.loadingFrames.add(index);
            
            const img = new Image();
            
            img.onload = () => {
                state.loadedImages.set(index, img);
                state.loadingFrames.delete(index);
                state.loadedCount++;
                
                // Update loader percentage
                if (state.isLoading && elements.loaderPercentage) {
                    const percent = Math.round((state.loadedCount / CONFIG.INITIAL_LOAD_COUNT) * 100);
                    elements.loaderPercentage.textContent = Math.min(percent, 100);
                }
                
                resolve(img);
            };
            
            img.onerror = () => {
                state.loadingFrames.delete(index);
                console.warn(`Failed to load frame ${index}: ${state.frames[index]}`);
                resolve(null);
            };
            
            img.src = CONFIG.FRAMES_DIR + state.frames[index];
        });
    }

    /**
     * Prefetch frames around the current position.
     * Uses intelligent loading to prioritize nearby frames.
     */
    function prefetchFrames(currentIndex) {
        const ahead = CONFIG.PREFETCH_AHEAD;
        const behind = CONFIG.PREFETCH_BEHIND;
        
        // Calculate range to load
        const start = Math.max(0, currentIndex - behind);
        const end = Math.min(state.totalFrames - 1, currentIndex + ahead);
        
        // Prioritize frames ahead of current position
        const framesToLoad = [];
        
        // Add frames ahead first
        for (let i = currentIndex; i <= end; i++) {
            if (!state.loadedImages.has(i) && !state.loadingFrames.has(i)) {
                framesToLoad.push(i);
            }
        }
        
        // Then add frames behind
        for (let i = currentIndex - 1; i >= start; i--) {
            if (!state.loadedImages.has(i) && !state.loadingFrames.has(i)) {
                framesToLoad.push(i);
            }
        }
        
        // Limit concurrent loads
        const toLoad = framesToLoad.slice(0, CONFIG.MAX_CONCURRENT_LOADS - state.loadingFrames.size);
        
        toLoad.forEach(index => loadFrame(index));
        
        // Memory management: unload distant frames
        if (state.loadedImages.size > CONFIG.MAX_CACHED_FRAMES) {
            cleanupDistantFrames(currentIndex);
        }
    }

    /**
     * Remove frames that are far from current position to save memory.
     */
    function cleanupDistantFrames(currentIndex) {
        const keepRange = CONFIG.PREFETCH_AHEAD + CONFIG.PREFETCH_BEHIND;
        const entries = [...state.loadedImages.entries()];
        
        // Sort by distance from current frame
        entries.sort((a, b) => {
            return Math.abs(a[0] - currentIndex) - Math.abs(b[0] - currentIndex);
        });
        
        // Remove furthest frames
        const toRemove = entries.slice(CONFIG.MAX_CACHED_FRAMES);
        toRemove.forEach(([index]) => {
            state.loadedImages.delete(index);
        });
    }

    // ============================================
    // Canvas Setup
    // ============================================
    
    function setupCanvas() {
        const firstImage = state.loadedImages.get(0);
        if (!firstImage) return;
        
        // Set canvas size to match image
        elements.canvas.width = firstImage.naturalWidth;
        elements.canvas.height = firstImage.naturalHeight;
        
        // Handle window resize
        handleResize();
        window.addEventListener('resize', handleResize, { passive: true });
    }

    function handleResize() {
        // Canvas sizing is handled by CSS max-width/max-height
        // This ensures it stays responsive
    }

    /**
     * Set up scroll space height based on frame count.
     */
    function setupScrollSpace() {
        // Calculate scroll height to give smooth animation
        // More frames = more scroll distance needed
        const scrollHeight = window.innerHeight * CONFIG.SCROLL_MULTIPLIER * 
                            (state.totalFrames / 30);
        
        elements.scrollSpacer.style.height = `${scrollHeight}px`;
        state.maxScroll = scrollHeight - window.innerHeight;
    }

    // ============================================
    // Rendering
    // ============================================
    
    /**
     * Render a specific frame to the canvas.
     */
    function renderFrame(index) {
        const img = state.loadedImages.get(index);
        
        if (!img) {
            // Try to find nearest loaded frame
            const nearest = findNearestLoadedFrame(index);
            if (nearest !== null) {
                renderFrame(nearest);
            }
            return;
        }
        
        // Clear and draw
        elements.ctx.clearRect(0, 0, elements.canvas.width, elements.canvas.height);
        elements.ctx.drawImage(img, 0, 0);
        
        state.currentFrame = index;
    }

    /**
     * Find the nearest loaded frame to the target.
     */
    function findNearestLoadedFrame(target) {
        if (state.loadedImages.has(target)) return target;
        
        for (let offset = 1; offset < 10; offset++) {
            if (state.loadedImages.has(target - offset)) return target - offset;
            if (state.loadedImages.has(target + offset)) return target + offset;
        }
        
        return null;
    }

    // ============================================
    // Animation Loop
    // ============================================
    
    function startAnimationLoop() {
        function animate() {
            updateAnimation();
            state.animationId = requestAnimationFrame(animate);
        }
        animate();
    }

    /**
     * Update animation state each frame.
     * Uses lerping for smooth frame transitions.
     */
    function updateAnimation() {
        // Calculate scroll progress
        const scrollProgress = Math.max(0, Math.min(1, state.scrollY / state.maxScroll));
        
        // Apply easing to scroll progress for smoother feel
        const easedProgress = easeInOutCubic(scrollProgress);
        
        // Calculate target frame
        state.targetFrame = Math.floor(easedProgress * (state.totalFrames - 1));
        
        // Lerp current frame towards target for smooth motion
        const frameDiff = state.targetFrame - state.currentFrame;
        
        if (Math.abs(frameDiff) > 0.5) {
            // Smoothly interpolate to target
            const newFrame = Math.round(
                state.currentFrame + frameDiff * CONFIG.EASING_INTENSITY
            );
            
            if (newFrame !== state.currentFrame) {
                renderFrame(newFrame);
                
                // Apply 3D depth effects
                apply3DEffects(frameDiff);
                
                // Prefetch frames around new position
                prefetchFrames(newFrame);
            }
        }
        
        // Update progress bar
        updateProgressBar(scrollProgress);
        
        // Store previous frame for velocity calculation
        state.previousFrame = state.currentFrame;
    }

    /**
     * Apply subtle 3D effects based on scroll velocity.
     */
    function apply3DEffects(velocity) {
        if (!elements.canvas) return;
        
        // Calculate scale based on scroll direction and speed
        const normalizedVelocity = Math.max(-5, Math.min(5, velocity));
        const scale = 1 + (normalizedVelocity * CONFIG.DEPTH_SCALE_FACTOR);
        const clampedScale = Math.max(CONFIG.MIN_SCALE, Math.min(CONFIG.MAX_SCALE, scale));
        
        // Calculate subtle rotation for depth
        const rotateX = -normalizedVelocity * CONFIG.DEPTH_ROTATE_FACTOR;
        
        // Apply transform
        elements.canvas.style.transform = 
            `scale(${clampedScale}) perspective(1000px) rotateX(${rotateX}deg)`;
    }

    /**
     * Cubic easing function for smooth scroll-to-frame mapping.
     */
    function easeInOutCubic(t) {
        return t < 0.5
            ? 4 * t * t * t
            : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }

    function updateProgressBar(progress) {
        if (elements.progressFill) {
            elements.progressFill.style.width = `${progress * 100}%`;
        }
    }

    // ============================================
    // Event Listeners
    // ============================================
    
    function setupEventListeners() {
        // Scroll handler with passive listener for performance
        window.addEventListener('scroll', handleScroll, { passive: true });
        
        // Touch handling for mobile
        if (state.isMobile) {
            document.addEventListener('touchstart', handleTouchStart, { passive: true });
            document.addEventListener('touchmove', handleTouchMove, { passive: true });
        }
        
        // Visibility change - pause when not visible
        document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    /**
     * Handle scroll events.
     */
    function handleScroll() {
        state.scrollY = window.scrollY || window.pageYOffset;
        state.lastScrollTime = performance.now();
        
        // Show progress bar when scrolling starts
        if (state.scrollY > 50) {
            elements.progressBar.classList.add('visible');
            elements.scrollIndicator.classList.add('hidden');
        } else {
            elements.progressBar.classList.remove('visible');
            elements.scrollIndicator.classList.remove('hidden');
        }
    }

    /**
     * Initial touch position tracking.
     */
    let touchStartY = 0;
    
    function handleTouchStart(e) {
        touchStartY = e.touches[0].clientY;
    }

    /**
     * Track touch movement for smoother scrolling.
     */
    function handleTouchMove(e) {
        const touchY = e.touches[0].clientY;
        const deltaY = touchStartY - touchY;
        touchStartY = touchY;
        
        // Update scroll position
        state.scrollY = Math.max(0, window.scrollY);
    }

    /**
     * Pause animation when page is hidden.
     */
    function handleVisibilityChange() {
        if (document.hidden && state.animationId) {
            cancelAnimationFrame(state.animationId);
            state.animationId = null;
        } else if (!document.hidden && !state.animationId) {
            startAnimationLoop();
        }
    }

    // ============================================
    // UI Helpers
    // ============================================
    
    function hideLoader() {
        if (elements.loader) {
            elements.loader.classList.add('hidden');
        }
    }

    function showError(message) {
        const loader = elements.loader;
        if (loader) {
            loader.innerHTML = `
                <div class="loader-content">
                    <p style="color: #ff6b35;">${message}</p>
                    <p class="loader-hint">Please check the console for details.</p>
                </div>
            `;
        }
    }

    // ============================================
    // Start
    // ============================================
    
    // Initialize when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

})();
