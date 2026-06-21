import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import IonIcon from "@react-native-vector-icons/ionicons";
import { useTheme } from "styled-components/native";
import { normalize, typography, Button } from "@/components/ui";

export default function Index() {
  const { colors } = useTheme();

  return (
    <SafeAreaView>
      <View>
        <View>
          <View>
            <IonIcon
              name="fast-food"
              size={normalize(24)}
              color={colors.brandPrimary100}
            />
          </View>
          <Text
            style={{
              ...typography.h2,
            }}
          >
            EatMeal
          </Text>
          <Text>Good food, delivered fast!</Text>
        </View>

        <View>
          <Button
            title="Let's Get Started"
            onPress={() => {
              console.log("Button pressed");
            }}
            appearance="primary"
          />
          <Text>I already have an account</Text>
          <View>
            <IonIcon
              name="arrow-forward"
              size={24}
              color={colors.brandPrimary100}
            />
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}
