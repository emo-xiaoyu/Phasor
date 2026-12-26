import type React from 'react';

export interface PhasorLogoProps {
  size?: number;
  className?: string;
}

export const PhasorLogo: React.FC<PhasorLogoProps> = ({ size = 32, className = '' }) => {
  return (
    <img
      src="/icon-192.png"
      width={size}
      height={size}
      alt="Phasor"
      draggable={false}
      className={`shrink-0 object-contain select-none ${className}`}
    />
  );
};

export default PhasorLogo;
