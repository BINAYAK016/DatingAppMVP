import React, { useState } from "react";
import { View, Text, Pressable } from "react-native";
import { BottomSheet, Button, Chip } from "./ui";
import { useTheme } from "../theme";
export function BirthPicker({
  value,
  onSelect,
  onOpenChange,
}: {
  value: string;
  onOpenChange?: (open: boolean) => void;
  onSelect: (iso: string) => void;
}) {
  const { s, C } = useTheme();
  const [open, setVisible] = useState(false),
    [year, setYear] = useState(0),
    [month, setMonth] = useState(0);
  const setOpen = (next: boolean) => {
    setVisible(next);
    onOpenChange?.(next);
  };
  const last = new Date().getFullYear() - 18;
  const [page, setPage] = useState(0);
  const values = Array.from(
    { length: year ? (month ? new Date(year, month, 0).getDate() : 12) : 20 },
    (_, i) => (year ? i + 1 : last - page * 20 - i),
  );
  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          setYear(0);
          setMonth(0);
          setPage(
            Math.max(
              0,
              Math.min(
                4,
                Math.floor((last - (Number(value.slice(0, 4)) || last)) / 20),
              ),
            ),
          );
          setOpen(true);
        }}
        style={{
          minHeight: 44,
          justifyContent: "center",
          alignSelf: "flex-start",
        }}
      >
        <Text style={s.link}>Choose from calendar</Text>
      </Pressable>
      <BottomSheet
        visible={open}
        onClose={() => setOpen(false)}
        title={
          !year
            ? "Birth year"
            : !month
              ? `Month · ${year}`
              : new Date(year, month - 1, 1).toLocaleDateString([], {
                  month: "long",
                  year: "numeric",
                })
        }
      >
        <View style={[s.wrap, { gap: 6 }]}>
          {values.map((i) => (
            <Chip
              key={i}
              label={
                year && !month
                  ? new Date(year, i - 1, 1).toLocaleDateString([], {
                      month: "short",
                    })
                  : String(i)
              }
              onPress={() => {
                if (!year) setYear(i);
                else if (!month) setMonth(i);
                else {
                  onSelect(
                    [year, month, i]
                      .map((n) => String(n).padStart(2, "0"))
                      .join("-"),
                  );
                  setOpen(false);
                }
              }}
            />
          ))}
        </View>
        {year ? (
          <Button
            secondary
            title={month ? "Change month" : "Change year"}
            onPress={() => (month ? setMonth(0) : setYear(0))}
          />
        ) : (
          <View
            style={[s.row, { justifyContent: "space-between", marginTop: 16 }]}
          >
            {[-1, 1].map((v) => (
              <Pressable
                key={v}
                disabled={page + v < 0 || page + v > 4}
                style={{ padding: 12 }}
                onPress={() => setPage(page + v)}
              >
                <Text
                  style={[
                    s.link,
                    (page + v < 0 || page + v > 4) && { color: C.muted },
                  ]}
                >
                  {v < 0 ? "More recent" : "Earlier years"}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </BottomSheet>
    </>
  );
}
