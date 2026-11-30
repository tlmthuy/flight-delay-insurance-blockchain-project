import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import App from "./App";
import { listFlights } from "./services/quoteService";

describe("App smoke test", () => {
  it("renders the flight list and the empty quote panel without a wallet", () => {
    // Strip the <!-- --> markers React inserts between adjacent text nodes.
    const html = renderToString(<App />).replaceAll("<!-- -->", "");
    for (const flight of listFlights()) {
      expect(html).toContain(`${flight.carrier} ${flight.flightNumber}`);
    }
    expect(html).toContain("Chọn một chuyến bay");
    expect(html).toContain("Cài ví (MetaMask)");
  });
});
