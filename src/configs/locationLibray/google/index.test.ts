import { expect } from "chai";
import sinon from "sinon";
import { IntegrationError } from "configs/errors";
import * as helpers from "utils/helpers";
import { googleGeocoding } from "./index";

const component = (long_name: string, ...types: string[]) => ({
  long_name,
  short_name: long_name === "Nigeria" ? "NG" : long_name,
  types,
});

describe("googleGeocoding.reverse() maps Google's reverse geocoding response", () => {
  let axiosApi: sinon.SinonStub;

  beforeEach(() => {
    axiosApi = sinon.stub(helpers, "axiosApi");
  });

  it("should map the first result into street, city, state, country and formatted address", async () => {
    axiosApi.resolves({
      status: "OK",
      results: [
        {
          formatted_address: "12 Admiralty Way, Lekki Phase 1, Lagos, Nigeria",
          address_components: [
            component("12", "street_number"),
            component("Admiralty Way", "route"),
            component("Lekki", "locality", "political"),
            component("Lagos", "administrative_area_level_1", "political"),
            component("Nigeria", "country", "political"),
          ],
        },
      ],
    });

    const result = await googleGeocoding.reverse(6.44741, 3.47468);

    expect(result).to.deep.equal({
      street: "12 Admiralty Way",
      city: "Lekki",
      state: "Lagos",
      country: "Nigeria",
      countryCode: "NG",
      formattedAddress: "12 Admiralty Way, Lekki Phase 1, Lagos, Nigeria",
    });
    expect(axiosApi.firstCall.args[2].params.latlng).to.equal("6.44741,3.47468");
    expect(axiosApi.firstCall.args[2].timeout).to.equal(5000);
  });

  it("should fall back to the LGA for city and null for a missing street", async () => {
    axiosApi.resolves({
      status: "OK",
      results: [
        {
          formatted_address: "Ikorodu, Lagos, Nigeria",
          address_components: [
            component("Ikorodu", "administrative_area_level_2", "political"),
            component("Lagos", "administrative_area_level_1", "political"),
            component("Nigeria", "country", "political"),
          ],
        },
      ],
    });

    const result = await googleGeocoding.reverse(6.6, 3.5);

    expect(result).to.include({ street: null, city: "Ikorodu" });
  });

  it("should return null when Google has no address for the point", async () => {
    axiosApi.resolves({ status: "ZERO_RESULTS", results: [] });

    expect(await googleGeocoding.reverse(0, 0)).to.equal(null);
  });

  it("should throw an IntegrationError when Google rejects the request", async () => {
    axiosApi.resolves({ status: "REQUEST_DENIED", error_message: "The provided API key is invalid.", results: [] });

    await expect(googleGeocoding.reverse(6.4, 3.4)).to.be.rejectedWith(IntegrationError, "REQUEST_DENIED");
  });
});
