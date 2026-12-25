import React from "react";

/** Instagram's app icon as it is today: the white camera on its bright yellow-to-violet square (`plain`: the camera alone) */
export const InstaMark = ({ className = "w-5 h-5", plain }) => {
  const camera = (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={plain ? className : "w-full h-full"} fill="#fff">
      <path
        fillRule="evenodd"
        d="M8.6 4h6.8A4.6 4.6 0 0 1 20 8.6v6.8a4.6 4.6 0 0 1-4.6 4.6H8.6A4.6 4.6 0 0 1 4 15.400V8.600A4.600 4.600 0 0 1 8.600 4Zm.1 1.600A3.100 3.100 0 0 0 5.600 8.700v6.600a3.100 3.100 0 0 0 3.100 3.100h6.600a3.100 3.100 0 0 0 3.100-3.100V8.700a3.100 3.100 0 0 0-3.100-3.100H8.700ZM12 7.900a4.100 4.100 0 1 1 0 8.200 4.100 4.100 0 0 1 0-8.200Zm0 1.600a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5Zm4.300-2.750a.95.95 0 1 1 0 1.900.95.95 0 0 1 0-1.900Z"
      />
    </svg>
  );
  return plain ? camera : <span aria-hidden="true" className={`insta-mark inline-block shrink-0 ${className}`}>{camera}</span>;
};
