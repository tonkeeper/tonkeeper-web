import type { SVGProps } from 'react';

/** The blurred blue light behind the key on the quantum readiness banner. */
export const QuantumReadinessGlow = (props: SVGProps<SVGSVGElement>) => (
    <svg
        xmlns="http://www.w3.org/2000/svg"
        width="230.421"
        height="293.162"
        viewBox="0 0 230.421 293.162"
        fill="none"
        overflow="visible"
        {...props}
    >
        <g filter="url(#quantum-readiness-glow-blur)">
            <path
                d="M159.697 243.162L156.816 225.265L180.421 189.435L166.455 142.866L177.809 50L50 111.67L159.697 243.162Z"
                fill="url(#quantum-readiness-glow-fill)"
            />
        </g>
        <defs>
            <filter
                id="quantum-readiness-glow-blur"
                x="0"
                y="0"
                width="230.421"
                height="293.162"
                filterUnits="userSpaceOnUse"
                colorInterpolationFilters="sRGB"
            >
                <feFlood floodOpacity="0" result="BackgroundImageFix" />
                <feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape" />
                <feGaussianBlur stdDeviation="25" result="effect1_foregroundBlur" />
            </filter>
            <linearGradient
                id="quantum-readiness-glow-fill"
                x1="118.747"
                y1="102.918"
                x2="97.8904"
                y2="172.57"
                gradientUnits="userSpaceOnUse"
            >
                <stop stopColor="#2397FF" />
                <stop offset="0.125" stopColor="#2292FF" />
                <stop offset="0.25" stopColor="#218DFF" />
                <stop offset="0.375" stopColor="#1F88FF" />
                <stop offset="0.5" stopColor="#1E83FF" />
                <stop offset="0.625" stopColor="#1C7EFF" />
                <stop offset="0.75" stopColor="#1B7AFF" />
                <stop offset="0.875" stopColor="#1975FF" />
                <stop offset="1" stopColor="#1871FF" />
            </linearGradient>
        </defs>
    </svg>
);
