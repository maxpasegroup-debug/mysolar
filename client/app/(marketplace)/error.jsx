"use client";

import { Button } from "@heroui/react";

export default function ListingError({ reset }) {
  return (
    <section role="alert" className="mp-section">
      <header className="energy-masthead">
        <h1>Listings are unavailable</h1>
        <p>We couldn’t load the published listings. Try again in a moment.</p>
      </header>
      <div>
        <Button className="mp-cta" onPress={reset}>
          Try again
        </Button>
      </div>
    </section>
  );
}
