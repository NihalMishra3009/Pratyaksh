import React from 'react';

export const HarborSilhouette: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    viewBox="0 0 600 136"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`pointer-events-none select-none ${className}`}
    aria-hidden="true"
  >
    <defs>
      {/* Horizontal slate-to-transparent fade */}
      <linearGradient id="harbor-slate-fade" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#6F757D" stopOpacity="0.92" />
        <stop offset="55%" stopColor="#848788" stopOpacity="0.78" />
        <stop offset="82%" stopColor="#9B9A96" stopOpacity="0.38" />
        <stop offset="100%" stopColor="#9B9A96" stopOpacity="0" />
      </linearGradient>

      {/* Water horizon strip & soft downward reflection */}
      <linearGradient id="harbor-water-strip" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#7C8085" stopOpacity="0.36" />
        <stop offset="65%" stopColor="#8D8F8E" stopOpacity="0.24" />
        <stop offset="100%" stopColor="#9B9A96" stopOpacity="0" />
      </linearGradient>

      <linearGradient id="harbor-reflection-v" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#6F757D" stopOpacity="0.34" />
        <stop offset="100%" stopColor="#9B9A96" stopOpacity="0" />
      </linearGradient>
    </defs>

    {/* Calm bottom water horizon band (~26px high) */}
    <rect x="0" y="110" width="600" height="26" fill="url(#harbor-water-strip)" />
    {/* Soft downward reflection wash under masts, hull & cranes */}
    <g fill="url(#harbor-reflection-v)" opacity="0.55">
      <rect x="14" y="110" width="128" height="16" />
      <rect x="180" y="110" width="190" height="18" />
      <rect x="385" y="110" width="135" height="14" />
    </g>

    {/* Grounded dockline & silhouettes */}
    <g fill="url(#harbor-slate-fade)" stroke="url(#harbor-slate-fade)">
      {/* Dock quay wall */}
      <rect x="0" y="106" width="545" height="4" stroke="none" />

      {/* 1. Left edge industrial port masts, silos/stacks & slim crane booms */}
      <rect x="8" y="84" width="14" height="22" stroke="none" />
      <rect x="26" y="76" width="12" height="30" stroke="none" />
      <rect x="42" y="90" width="18" height="16" stroke="none" />
      {/* Tall industrial masts & stacks */}
      <rect x="18" y="48" width="2.4" height="36" stroke="none" />
      <rect x="52" y="54" width="2.4" height="36" stroke="none" />
      <rect x="78" y="64" width="2.2" height="42" stroke="none" />
      <rect x="86" y="42" width="3" height="64" stroke="none" />
      {/* Left slim crane boom */}
      <line x1="88" y1="45" x2="132" y2="28" strokeWidth="2.2" />
      <line x1="88" y1="54" x2="120" y2="34" strokeWidth="1.2" />
      <line x1="88" y1="45" x2="64" y2="56" strokeWidth="1.6" />
      {/* Left docked vessel superstructure & hull */}
      <path d="M 96 106 L 104 92 L 178 92 L 184 106 Z" stroke="none" />
      <rect x="108" y="81" width="16" height="11" stroke="none" />
      <rect x="128" y="85" width="36" height="7" stroke="none" />
      <rect x="112" y="68" width="2" height="13" stroke="none" />

      {/* 2. Detailed Lattice STS Gantry Crane 1 (middle) */}
      <g strokeWidth="1.8" fill="none">
        {/* A-frame legs */}
        <line x1="202" y1="106" x2="212" y2="34" strokeWidth="2.5" />
        <line x1="242" y1="106" x2="232" y2="34" strokeWidth="2.5" />
        {/* Inner cross-bracing trusses */}
        <line x1="206" y1="84" x2="238" y2="84" strokeWidth="1.5" />
        <line x1="208" y1="62" x2="236" y2="62" strokeWidth="1.5" />
        <line x1="206" y1="84" x2="236" y2="62" strokeWidth="1.2" />
        <line x1="238" y1="84" x2="208" y2="62" strokeWidth="1.2" />
        <line x1="208" y1="62" x2="232" y2="38" strokeWidth="1.2" />
        <line x1="236" y1="62" x2="212" y2="38" strokeWidth="1.2" />
        {/* Apex & stay cables */}
        <polygon points="212,34 222,18 232,34" strokeWidth="1.8" />
        <line x1="222" y1="18" x2="274" y2="34" strokeWidth="1.4" />
        <line x1="222" y1="18" x2="178" y2="42" strokeWidth="1.4" />
        {/* Raised horizontal boom */}
        <line x1="176" y1="42" x2="278" y2="33" strokeWidth="2.8" />
        <line x1="188" y1="46" x2="268" y2="38" strokeWidth="1.3" />
      </g>

      {/* 2b. Detailed Lattice STS Gantry Crane 2 (middle-right) */}
      <g strokeWidth="1.8" fill="none">
        <line x1="296" y1="106" x2="306" y2="38" strokeWidth="2.4" />
        <line x1="334" y1="106" x2="324" y2="38" strokeWidth="2.4" />
        <line x1="300" y1="86" x2="330" y2="86" strokeWidth="1.4" />
        <line x1="302" y1="64" x2="328" y2="64" strokeWidth="1.4" />
        <line x1="300" y1="86" x2="328" y2="64" strokeWidth="1.1" />
        <line x1="330" y1="86" x2="302" y2="64" strokeWidth="1.1" />
        <polygon points="306,38 315,23 324,38" strokeWidth="1.7" />
        <line x1="315" y1="23" x2="364" y2="38" strokeWidth="1.3" />
        <line x1="315" y1="23" x2="274" y2="45" strokeWidth="1.3" />
        <line x1="272" y1="45" x2="368" y2="37" strokeWidth="2.6" />
        <line x1="282" y1="49" x2="358" y2="41" strokeWidth="1.2" />
      </g>

      {/* 3. Grounded Container Ship Hull & Container Stacks underneath cranes */}
      <path d="M 356 106 L 366 93 L 502 93 L 516 106 Z" stroke="none" />
      {/* Container tiers on deck */}
      <rect x="378" y="84" width="24" height="9" stroke="none" />
      <rect x="405" y="82" width="28" height="11" stroke="none" />
      <rect x="436" y="85" width="22" height="8" stroke="none" />
      {/* Bridge superstructure & mast */}
      <rect x="468" y="77" width="20" height="16" stroke="none" />
      <rect x="476" y="64" width="2" height="13" stroke="none" />
    </g>
  </svg>
);
