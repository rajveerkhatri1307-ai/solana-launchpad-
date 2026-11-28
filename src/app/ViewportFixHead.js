"use client";

import React from "react";

export default function ViewportFixHead() {
  return (
    <style jsx global>{`
      @media (max-width: 768px) {
        input, select, textarea {
          font-size: 16px !important;
        }
        body {
          padding-bottom: 68px;
        }
      }
      .no-scrollbar::-webkit-scrollbar {
        display: none;
      }
      .no-scrollbar {
        -ms-overflow-style: none;
        scrollbar-width: none;
      }
    `}</style>
  );
} 
