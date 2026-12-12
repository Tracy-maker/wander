import axios from "axios";
import { GEO_API_URL, geoApiOptions } from "../../config";

type ProviderCity = {latitude: number; longitude: number; name: string; countryCode: string};
export type CityOption = {value: string; label: string};
const getLoadOptions = async (inputValue: string): Promise<{options: CityOption[]}> => {
  try {
    const response = await axios.get<{data: ProviderCity[]}>(`${GEO_API_URL}/cities`, {
      ...geoApiOptions,
      params: {
        minPopulation: 1000000,
        namePrefix: inputValue,
      },
    });
    if (response.status !==200) {
      throw new Error(`Network response was not ok: ${response.status}`);
    }
    const options = response.data.data.map((city) => ({
      value: `${city.latitude} ${city.longitude}`,
      label: `${city.name}, ${city.countryCode}`,
    }));
    return { options: options };
  } catch (error) {
    console.error(error);
    return { options: [] };
  }
};

export default getLoadOptions;
