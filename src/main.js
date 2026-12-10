import './style.css';
import * as THREE from 'three';
import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/**
 * Splits element text into word wrapper spans for kinetic typography reveals.
 * @param {HTMLElement | null} element
 * @returns {HTMLElement[]}
 */
function splitWords(element) {
  if (!element) return [];
  const text = element.textContent?.trim() ?? '';
  if (!text) return [];

  const words = text.split(/\s+/);
  element.textContent = '';

  return words.map((word, index) => {
    const outer = document.createElement('span');
    outer.style.display = 'inline-block';
    outer.style.overflow = 'hidden';
    outer.style.verticalAlign = 'top';

    const inner = document.createElement('span');
    inner.style.display = 'inline-block';
    inner.textContent = word;

    outer.appendChild(inner);
    element.appendChild(outer);

    if (index < words.length - 1) {
      element.appendChild(document.createTextNode(' '));
    }

    return inner;
  });
}

/**
 * Initializes the Three.js WebGL shader backdrop, particle field, and 3D centerpiece.
 * Fails gracefully if WebGL is unavailable so the page never remains blocked on the loader.
 * @returns {{ updateScroll: (progress: number) => void, destroy: () => void }}
 */
function initWebGL() {
  const canvas = document.getElementById('webgl-canvas');
  if (!canvas) {
    return { updateScroll: () => {}, destroy: () => {} };
  }

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch {
    return { updateScroll: () => {}, destroy: () => {} };
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    55,
    window.innerWidth / window.innerHeight,
    0.1,
    100
  );
  camera.position.z = 8;

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  // Fluid shader backdrop plane
  const shaderUniforms = {
    uTime: { value: 0 },
    uScroll: { value: 0 },
    uMouse: { value: new THREE.Vector2(0, 0) },
    uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
  };

  const backdropGeo = new THREE.PlaneGeometry(36, 22, 1, 1);
  const backdropMat = new THREE.ShaderMaterial({
    uniforms: shaderUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uScroll;
      uniform vec2 uMouse;
      varying vec2 vUv;

      void main() {
        vec2 uv = vUv;
        float wave1 = sin(uv.x * 4.0 + uTime * 0.35 + uScroll * 3.0) * 0.5 + 0.5;
        float wave2 = cos(uv.y * 3.5 - uTime * 0.25 + uMouse.x * 0.8) * 0.5 + 0.5;
        float glow = smoothstep(0.15, 0.95, wave1 * wave2);

        vec3 base = vec3(0.039, 0.039, 0.055);
        vec3 indigo = vec3(0.388, 0.400, 0.945);
        vec3 violet = vec3(0.659, 0.333, 0.969);
        vec3 pink = vec3(0.925, 0.286, 0.600);

        vec3 accent = mix(indigo, violet, sin(uScroll * 3.14159 + uv.x) * 0.5 + 0.5);
        accent = mix(accent, pink, smoothstep(0.4, 1.0, uScroll) * 0.45);

        float radial = 1.0 - distance(uv, vec2(0.5 + uMouse.x * 0.08, 0.5 + uMouse.y * 0.08));
        vec3 color = base + accent * glow * max(radial, 0.0) * 0.24;
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  const backdrop = new THREE.Mesh(backdropGeo, backdropMat);
  backdrop.position.z = -10;
  scene.add(backdrop);

  // Wireframe geometric centerpiece
  const coreGroup = new THREE.Group();
  const torusGeo = new THREE.TorusKnotGeometry(1.7, 0.48, 140, 24);
  const torusMat = new THREE.MeshBasicMaterial({
    color: 0xa855f7,
    wireframe: true,
    transparent: true,
    opacity: 0.22,
  });
  const torusMesh = new THREE.Mesh(torusGeo, torusMat);
  coreGroup.add(torusMesh);

  const icoGeo = new THREE.IcosahedronGeometry(2.6, 1);
  const icoMat = new THREE.MeshBasicMaterial({
    color: 0x6366f1,
    wireframe: true,
    transparent: true,
    opacity: 0.12,
  });
  const icoMesh = new THREE.Mesh(icoGeo, icoMat);
  coreGroup.add(icoMesh);
  scene.add(coreGroup);

  // Depth particle field
  const particleCount = 700;
  const positions = new Float32Array(particleCount * 3);
  const colors = new Float32Array(particleCount * 3);
  const palette = [
    new THREE.Color('#6366f1'),
    new THREE.Color('#a855f7'),
    new THREE.Color('#ec4899'),
  ];

  for (let i = 0; i < particleCount; i++) {
    const i3 = i * 3;
    positions[i3] = (Math.random() - 0.5) * 24;
    positions[i3 + 1] = (Math.random() - 0.5) * 20;
    positions[i3 + 2] = (Math.random() - 0.5) * 16 - 2;

    const c = palette[i % palette.length];
    colors[i3] = c.r;
    colors[i3 + 1] = c.g;
    colors[i3 + 2] = c.b;
  }

  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  particleGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const particleMat = new THREE.PointsMaterial({
    size: 0.06,
    vertexColors: true,
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const particles = new THREE.Points(particleGeo, particleMat);
  scene.add(particles);

  let targetMouseX = 0;
  let targetMouseY = 0;
  let scrollProgress = 0;
  let rafId = 0;
  const clock = new THREE.Clock();

  const onMouseMove = (event) => {
    targetMouseX = (event.clientX / window.innerWidth) * 2 - 1;
    targetMouseY = -(event.clientY / window.innerHeight) * 2 + 1;
  };

  const onResize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    shaderUniforms.uResolution.value.set(window.innerWidth, window.innerHeight);
  };

  window.addEventListener('mousemove', onMouseMove, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });

  const animate = () => {
    rafId = requestAnimationFrame(animate);
    const elapsed = clock.getElapsedTime();

    shaderUniforms.uTime.value = elapsed;
    shaderUniforms.uScroll.value += (scrollProgress - shaderUniforms.uScroll.value) * 0.08;
    shaderUniforms.uMouse.value.x += (targetMouseX - shaderUniforms.uMouse.value.x) * 0.05;
    shaderUniforms.uMouse.value.y += (targetMouseY - shaderUniforms.uMouse.value.y) * 0.05;

    // Choreograph 3D centerpiece across scroll depth
    const s = shaderUniforms.uScroll.value;
    coreGroup.rotation.x = elapsed * 0.14 + s * Math.PI * 1.5;
    coreGroup.rotation.y = elapsed * 0.2 + s * Math.PI * 2.2;
    coreGroup.position.x = Math.sin(s * Math.PI * 2) * 2.4 + shaderUniforms.uMouse.value.x * 0.4;
    coreGroup.position.y = Math.cos(s * Math.PI * 2) * 0.8 + shaderUniforms.uMouse.value.y * 0.3;
    const scale = 1 + Math.sin(s * Math.PI) * 0.25;
    coreGroup.scale.setScalar(scale);

    icoMesh.rotation.y = -elapsed * 0.12;
    particles.rotation.y = elapsed * 0.03 + s * 0.6;
    particles.rotation.x = s * 0.35 + shaderUniforms.uMouse.value.y * 0.08;

    camera.position.x += (shaderUniforms.uMouse.value.x * 0.45 - camera.position.x) * 0.04;
    camera.position.y += (shaderUniforms.uMouse.value.y * 0.3 - camera.position.y) * 0.04;
    camera.lookAt(0, 0, 0);

    renderer.render(scene, camera);
  };

  animate();

  return {
    updateScroll: (progress) => {
      scrollProgress = progress;
    },
    destroy: () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('resize', onResize);
      backdropGeo.dispose();
      backdropMat.dispose();
      torusGeo.dispose();
      torusMat.dispose();
      icoGeo.dispose();
      icoMat.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      renderer.dispose();
    },
  };
}

/**
 * Sets up Lenis inertial smooth scrolling synced with GSAP + ScrollTrigger scenes.
 * @param {(progress: number) => void} onScrollProgress
 */
function initExperience(onScrollProgress) {
  const lenis = new Lenis({
    duration: 1.2,
    easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
    smoothWheel: true,
  });

  const onLenisScroll = ({ progress }) => {
    ScrollTrigger.update();
    onScrollProgress(progress || 0);
  };
  lenis.on('scroll', onLenisScroll);

  const tick = (time) => {
    lenis.raf(time * 1000);
  };
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);

  const ctx = gsap.context(() => {
    // Global top scroll progress indicator
    gsap.to('.scroll-progress', {
      scaleX: 1,
      ease: 'none',
      scrollTrigger: {
        trigger: 'main',
        start: 'top top',
        end: 'bottom bottom',
        scrub: true,
      },
    });

    // Hero entrance choreography
    const heroTl = gsap.timeline({ delay: 0.15 });
    heroTl
      .to('.title-line', {
        opacity: 1,
        y: 0,
        duration: 0.9,
        stagger: 0.14,
        ease: 'power3.out',
      })
      .to(
        '.scroll-indicator',
        {
          opacity: 1,
          y: 0,
          duration: 0.7,
          ease: 'power2.out',
        },
        '-=0.35'
      );

    // Hero scroll-out parallax
    gsap.to('.hero-content', {
      y: -80,
      opacity: 0.2,
      ease: 'none',
      scrollTrigger: {
        trigger: '#hero',
        start: 'top top',
        end: 'bottom top',
        scrub: 1,
      },
    });

    // Section headers kinetic line + clip reveal
    gsap.utils.toArray('.section-header').forEach((header) => {
      const title = header.querySelector('.section-title');
      const line = header.querySelector('.section-line');

      const headerTl = gsap.timeline({
        scrollTrigger: {
          trigger: header,
          start: 'top 82%',
          toggleActions: 'play none none reverse',
        },
      });

      if (title) {
        headerTl.fromTo(
          title,
          { opacity: 0, y: 36, clipPath: 'inset(0 0 100% 0)' },
          { opacity: 1, y: 0, clipPath: 'inset(0 0 0% 0)', duration: 0.8, ease: 'power3.out' }
        );
      }

      if (line) {
        headerTl.fromTo(
          line,
          { scaleX: 0, transformOrigin: 'left' },
          { scaleX: 1, duration: 0.65, ease: 'power2.out' },
          '-=0.45'
        );
      }
    });

    // About section: kinetic word-by-word scrubbed reveal
    const aboutWords = splitWords(document.querySelector('.about-text'));
    if (aboutWords.length > 0) {
      gsap.fromTo(
        aboutWords,
        { y: '110%', opacity: 0.15 },
        {
          y: '0%',
          opacity: 1,
          stagger: 0.04,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: '#about',
            start: 'top 75%',
            end: 'center center',
            scrub: 1,
          },
        }
      );
    }

    // Experience timeline items
    gsap.utils.toArray('.timeline-item').forEach((item, idx) => {
      gsap.to(item, {
        opacity: 1,
        x: 0,
        duration: 0.8,
        delay: idx * 0.08,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: item,
          start: 'top 82%',
          toggleActions: 'play none none reverse',
        },
      });
    });

    // Projects section: pinned 3D perspective sequence on desktop, responsive reveal on mobile
    const mm = gsap.matchMedia();

    mm.add('(min-width: 900px)', () => {
      const projectsTl = gsap.timeline({
        scrollTrigger: {
          trigger: '#projects',
          start: 'top top',
          end: '+=100%',
          pin: true,
          scrub: 0.4,
          anticipatePin: 1,
        },
      });

      projectsTl
        .fromTo(
          '.project-card',
          {
            opacity: 0,
            y: 60,
            rotateY: 14,
            scale: 0.93,
            transformPerspective: 1000,
          },
          {
            opacity: 1,
            y: 0,
            rotateY: 0,
            scale: 1,
            stagger: 0.15,
            duration: 0.55,
            ease: 'power3.out',
          }
        )
        .to({}, { duration: 0.45 });
    });

    mm.add('(max-width: 899px)', () => {
      gsap.to('.project-card', {
        opacity: 1,
        y: 0,
        duration: 0.75,
        stagger: 0.15,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: '.projects-grid',
          start: 'top 82%',
          toggleActions: 'play none none reverse',
        },
      });
    });

    // Skills section: category & GPU-composited scaleX bar fills
    gsap.utils.toArray('.skill-category').forEach((category) => {
      const items = category.querySelectorAll('.skill-item');
      const fills = category.querySelectorAll('.skill-fill');

      const skillsTl = gsap.timeline({
        scrollTrigger: {
          trigger: category,
          start: 'top 82%',
          toggleActions: 'play none none reverse',
        },
      });

      skillsTl
        .to(category, {
          opacity: 1,
          y: 0,
          duration: 0.65,
          ease: 'power3.out',
        })
        .to(
          items,
          {
            opacity: 1,
            x: 0,
            duration: 0.55,
            stagger: 0.1,
            ease: 'power2.out',
          },
          '-=0.35'
        )
        .to(
          fills,
          {
            scaleX: (_, el) => Math.max(0, Math.min(1, Number(el.dataset.level || 0) / 100)),
            duration: 0.9,
            stagger: 0.1,
            ease: 'power3.out',
          },
          '-=0.4'
        );
    });

    // Contact links staggered entrance
    gsap.to('.contact-link', {
      opacity: 1,
      y: 0,
      duration: 0.7,
      stagger: 0.12,
      ease: 'power3.out',
      scrollTrigger: {
        trigger: '.contact-links',
        start: 'top 85%',
        toggleActions: 'play none none reverse',
      },
    });
  });

  ScrollTrigger.refresh();

  return () => {
    ctx.revert();
    lenis.off('scroll', onLenisScroll);
    gsap.ticker.remove(tick);
    lenis.destroy();
  };
}

function bootstrap() {
  const loader = document.getElementById('loader');
  const webgl = initWebGL();
  const cleanupExperience = initExperience(webgl.updateScroll);

  // Dismiss loading screen smoothly once scene & scroll choreography are ready
  requestAnimationFrame(() => {
    if (loader) {
      loader.classList.add('hidden');
    }
  });

  const cleanup = () => {
    cleanupExperience();
    webgl.destroy();
  };

  window.addEventListener('pagehide', cleanup, { once: true });
  if (import.meta.hot) {
    import.meta.hot.dispose(cleanup);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
