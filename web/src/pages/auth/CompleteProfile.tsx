import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button, Text } from "@/ui";
import {
  completeProfileSchema,
  type CompleteProfileInput,
} from "@/lib/schemas";
import { locationsByState, stateNames } from "@/mock/locations";
import type { LocationEntry } from "@/mock/locations";
import { reverseGeocode } from "@/lib/geocoding";
import { useCompleteProfileMutation, mockCompleteProfileResponse } from "@/store/api";
import { store } from "@/store";
import { parseError } from "@/lib/errors";
import { useMockData } from "@/lib/config";
import { useDispatch } from "react-redux";
import { type AppDispatch } from "@/store";
import { setAuth } from "@/store/authSlice";

type LocationMode = "gps" | "manual" | "idle";
type Coords = { lat: number; lng: number; label: string };

export function CompleteProfile() {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const [completeProfile] = useCompleteProfileMutation();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CompleteProfileInput>({
    resolver: zodResolver(completeProfileSchema),
    defaultValues: { countryCode: "+234" },
  });

  const [locationMode, setLocationMode] = useState<LocationMode>("idle");
  const [coords, setCoords] = useState<Coords | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [selectedState, setSelectedState] = useState("");
  const [selectedCity, setSelectedCity] = useState("");

  const citiesForState: LocationEntry[] = selectedState
    ? (locationsByState[selectedState] ?? [])
    : [];

  const requestGpsLocation = () => {
    if (!navigator.geolocation) {
      setGpsError("Your browser does not support location access.");
      setLocationMode("manual");
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        let label = "Your current location";
        try {
          label = await reverseGeocode(latitude, longitude);
        } catch {
          // fall back to generic label if reverse geocoding fails
        }
        setCoords({ lat: latitude, lng: longitude, label });
        setLocationMode("gps");
        setGpsLoading(false);
        setLocationError(null);
      },
      () => {
        setGpsError(
          "Location access was denied. Please select your area below.",
        );
        setLocationMode("manual");
        setGpsLoading(false);
      },
    );
  };

  const handleCitySelect = (cityName: string) => {
    setSelectedCity(cityName);
    const entry = citiesForState.find((c) => c.city === cityName);
    if (entry) {
      setCoords({
        lat: entry.latitude,
        lng: entry.longitude,
        label: `${entry.city}, ${entry.state}`,
      });
      setLocationError(null);
    }
  };

  const resetLocation = () => {
    setCoords(null);
    setLocationMode("idle");
    setSelectedState("");
    setSelectedCity("");
    setGpsError(null);
  };

  const onSubmit = async (data: CompleteProfileInput) => {
    if (!coords) {
      setLocationError("Please provide your location.");
      return;
    }
    setLocationError(null);
    setSubmitError(null);

    //read userId from redux
    const userId = store.getState().auth.user.id;

    try {
      const payload = {
        ...data,
        lat: coords.lat,
        lng: coords.lng,
        userId,
        loginOption: "EMAIL",
      };
      const res = useMockData
        ? mockCompleteProfileResponse(payload)
        : await completeProfile(payload).unwrap();

      if (res.user.isComplete) {
        dispatch(setAuth({ accessToken: res.accessToken, user: res.user }));
        navigate("/home");
      }
    } catch (err) {
      setSubmitError(parseError(err));
    }
  };

  return (
    <main className="min-h-screen flex justify-center">
      <div className="w-full max-w-screen-md flex flex-col justify-center px-8 pb-16 pt-10">
        <Text as="h1" className="mb-2">
          Complete your profile
        </Text>
        <Text className="mb-8 text-foreground opacity-70">
          Tell us a bit about yourself so cooks nearby can serve you.
        </Text>

        <form
          onSubmit={handleSubmit(onSubmit)}
          noValidate
          className="flex flex-col gap-5"
        >
          {/* Full name */}
          <div>
            <label className="block text-sm font-medium text-foreground mb-1.5">
              Full name
            </label>
            <input
              {...register("fullName")}
              type="text"
              placeholder="e.g. Amina Yusuf"
              className="w-full h-[52px] rounded-xl border border-ring/30 bg-background px-4 text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring transition-colors"
            />
            {errors.fullName && (
              <p className="mt-1 text-sm text-destructive">
                {errors.fullName.message}
              </p>
            )}
          </div>

          {/* Phone */}
          <div>
            <label className="block text-sm font-medium text-foreground mb-1.5">
              Phone number
            </label>
            <div className="flex gap-2">
              <input
                {...register("countryCode")}
                type="text"
                className="w-20 h-[52px] rounded-xl border border-ring/30 bg-background px-3 text-foreground text-center outline-none focus:border-ring focus:ring-2 focus:ring-ring transition-colors"
              />
              <input
                {...register("phoneNumber")}
                type="tel"
                placeholder="08012345678"
                className="flex-1 h-[52px] rounded-xl border border-ring/30 bg-background px-4 text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring transition-colors"
              />
            </div>
            {(errors.countryCode || errors.phoneNumber) && (
              <p className="mt-1 text-sm text-destructive">
                {errors.countryCode?.message ?? errors.phoneNumber?.message}
              </p>
            )}
          </div>

          {/* Location */}
          <div>
            <label className="block text-sm font-medium text-foreground mb-1.5">
              Your location
            </label>

            {coords ? (
              <div className="flex items-center justify-between rounded-xl border border-primary/40 bg-primary/5 px-4 py-3">
                <div>
                  <p className="text-xs text-foreground/50 mb-0.5">
                    {locationMode === "gps" ? "GPS location" : "Selected area"}
                  </p>
                  <p className="text-sm font-medium text-foreground">
                    {coords.label}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetLocation}
                  className="text-xs text-foreground/40 hover:text-foreground/70 transition-colors"
                >
                  Change
                </button>
              </div>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full h-[52px] mb-3 border-ring/40"
                  onClick={requestGpsLocation}
                  disabled={gpsLoading}
                >
                  {gpsLoading
                    ? "Detecting location..."
                    : "Use my current location"}
                </Button>

                {gpsError && (
                  <p className="text-sm text-destructive mb-3">{gpsError}</p>
                )}

                {(locationMode === "manual" || gpsError) && (
                  <div className="flex flex-col gap-3">
                    <p className="text-xs text-foreground/50 text-center">
                      — or select your area —
                    </p>

                    <select
                      value={selectedState}
                      onChange={(e) => {
                        setSelectedState(e.target.value);
                        setSelectedCity("");
                        setCoords(null);
                      }}
                      className="w-full h-[52px] rounded-xl border border-ring/30 bg-background px-4 text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring transition-colors"
                    >
                      <option value="">Select state</option>
                      {stateNames.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>

                    {selectedState && (
                      <select
                        value={selectedCity}
                        onChange={(e) => handleCitySelect(e.target.value)}
                        className="w-full h-[52px] rounded-xl border border-ring/30 bg-background px-4 text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-ring transition-colors"
                      >
                        <option value="">Select city / area</option>
                        {citiesForState.map((c) => (
                          <option key={c.city} value={c.city}>
                            {c.city}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                {locationMode === "idle" && !gpsError && (
                  <p className="text-xs text-foreground/40 text-center">
                    We use your location to show you nearby cooks.
                  </p>
                )}
              </>
            )}

            {locationError && (
              <p className="mt-2 text-sm text-destructive">{locationError}</p>
            )}
          </div>

          {submitError && (
            <p className="text-sm text-destructive text-center">
              {submitError}
            </p>
          )}

          <Button
            type="submit"
            variant="default"
            className="w-full h-[61px] mt-2"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Saving..." : "Continue"}
          </Button>
        </form>
      </div>
    </main>
  );
}
