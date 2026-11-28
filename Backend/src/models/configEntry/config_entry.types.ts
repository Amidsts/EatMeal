/** What config_entries.value may hold, one shape per ConfigValueType. */
export type ConfigValue =
  | number
  | string
  | boolean
  | unknown[]
  | Record<string, unknown>;

export enum ConfigValueType {
  NUMBER = "NUMBER",
  BOOLEAN = "BOOLEAN",
  STRING = "STRING",
  JSON = "JSON",
  ARRAY = "ARRAY",
}
