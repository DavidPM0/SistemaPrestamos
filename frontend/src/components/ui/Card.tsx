import React from 'react';

export const Card: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className = '', ...props }) => {
  return (
    <div className={`bg-white rounded-xl border border-gray-200 p-6 ${className}`} {...props} />
  );
};
