"use client";

import { Button } from "@heroui/react";

export default function ListingError({ reset }) {
  return (
    <section role="alert" className="mp-section">
      <header className="resource-hero resource-catalogue">
        <div className="resource-intro">
          <h1>Listings are unavailable</h1>
          <p>We couldn’t load the published listings. Try again in a moment.</p>
          <Button className="resource-action" onPress={reset}>Try again</Button>
        </div>
        <div className="resource-art" aria-hidden="true" />
      </header>
    </section>
  );
}
