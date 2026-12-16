import React from 'react';
import CatalogueSection from '@/components/CatalogueSection';
import FeaturedQuartiers from '@/components/FeaturedQuartiers';
import FeaturedDestinations from '@/components/FeaturedDestinations';
import Experiences from '@/components/Experiences';

export default function HomeBelowFold() {
  return <>
    <div id="discover" className="scroll-mt-20"><CatalogueSection /></div>
    <FeaturedQuartiers />
    <FeaturedDestinations />
    <Experiences />
  </>;
}
