import React from 'react';
import * as Lucide from 'lucide-react';
const aliases = {
  'arrow-down-right':'ArrowDownRight','arrow-up-right':'ArrowUpRight','box-seam':'Package',
  'chat-dots':'MessageCircle','check-lg':'Check','chevron-down':'ChevronDown',download:'Download',
  'file-earmark-pdf':'FileDown',gem:'Gem','geo-alt':'MapPin','hand-thumbs-up':'ThumbsUp',
  headset:'Headset','heart':'Heart','house-heart-fill':'House','info-circle':'Info',
  message:'MessageSquare','phone':'Phone','search':'Search','shield-check':'ShieldCheck',truck:'Truck',
  whatsapp:'MessageCircle',email:'Mail',envelope:'Mail',company:'Building2',name:'User'
};
/** Centralized Lucide React adapter; legacy icon names map to Lucide components. */
export function Icon({ name = 'CircleHelp', size = 18, strokeWidth = 1.9, className = '', ...props }) {
  const Component = Lucide[aliases[name] || name] || Lucide.CircleHelp;
  return <Component size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" {...props} />;
}
