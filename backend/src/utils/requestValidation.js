function parseNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseInteger(value) {
  const parsed = parseNumber(value);
  return parsed !== null && Number.isInteger(parsed) ? parsed : null;
}

function parseBoolean(value) {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "string") {
    if (value.toLowerCase() === "true") {
      return true;
    }
    if (value.toLowerCase() === "false") {
      return false;
    }
  }

  return null;
}

function parseText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function parseStringList(value) {
  if (Array.isArray(value)) {
    return value.map((entry) => String(entry).trim()).filter(Boolean);
  }

  if (typeof value === "string") {
    return value
      .split(/[,\n;]/)
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  return [];
}

function addError(errors, field, message) {
  errors.push({ field, message });
}

function isAllowedValue(value, allowedValues) {
  return allowedValues.includes(value);
}

function parseNumberField({
  raw,
  key,
  fieldName = key,
  min = null,
  max = null,
  integer = false,
  required = false,
  errors,
  target,
}) {
  const hasValue = raw[key] !== undefined && raw[key] !== null && raw[key] !== "";

  if (!hasValue) {
    if (required) {
      addError(errors, fieldName, `${fieldName} is required.`);
    }
    return;
  }

  const parsed = integer ? parseInteger(raw[key]) : parseNumber(raw[key]);
  if (parsed === null) {
    addError(errors, fieldName, `${fieldName} must be a valid ${integer ? "integer" : "number"}.`);
    return;
  }

  if (min !== null && parsed < min) {
    addError(errors, fieldName, `${fieldName} must be at least ${min}.`);
    return;
  }

  if (max !== null && parsed > max) {
    addError(errors, fieldName, `${fieldName} must be at most ${max}.`);
    return;
  }

  target[key] = parsed;
}

function isJunkMealName(value) {
  const normalized = parseText(value).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const compact = normalized.replace(/\s/g, "");

  if (normalized.length < 2 || !/[a-z]{2}/.test(normalized)) {
    return true;
  }

  if (/^(test|testing|asdf|qwerty|foo|bar|n ?a|none|null|undefined)( \d+)?$/.test(normalized)) {
    return true;
  }

  return /^(.)\1+$/.test(compact);
}

function getNutritionWarnings(data) {
  if (
    data.calories === undefined ||
    data.protein === undefined ||
    data.carbs === undefined ||
    data.fats === undefined
  ) {
    return [];
  }

  const macroCalories = data.protein * 4 + data.carbs * 4 + data.fats * 9;
  const tolerance = Math.max(80, data.calories * 0.2);

  if (Math.abs(data.calories - macroCalories) <= tolerance) {
    return [];
  }

  return [
    `Calories (${data.calories}) do not closely match the entered macros (about ${Math.round(macroCalories)} kcal). Review the values before relying on this meal in totals.`,
  ];
}

function getNutritionMacroMismatch(data) {
  if (
    data.calories === undefined ||
    data.protein === undefined ||
    data.carbs === undefined ||
    data.fats === undefined
  ) {
    return null;
  }

  const macroCalories = data.protein * 4 + data.carbs * 4 + data.fats * 9;
  return {
    expectedCalories: macroCalories,
    difference: Math.abs(data.calories - macroCalories),
    hardLimit: Math.max(1000, data.calories * 0.75),
  };
}

function validateNutritionInput(raw = {}, { partial = false } = {}) {
  const errors = [];
  const warnings = [];
  const data = {};
  const mealName = parseText(raw.mealName);
  const hasMealName = raw.mealName !== undefined;

  if (!partial || hasMealName) {
    if (!mealName) {
      addError(errors, "mealName", "mealName is required.");
    } else if (mealName.length > 120) {
      addError(errors, "mealName", "mealName must be 120 characters or fewer.");
    } else if (isJunkMealName(mealName)) {
      addError(errors, "mealName", "Enter a descriptive meal name, not a test or placeholder value.");
    } else {
      data.mealName = mealName;
    }
  }

  parseNumberField({
    raw,
    key: "calories",
    min: 0,
    max: 12000,
    required: !partial,
    errors,
    target: data,
  });
  parseNumberField({
    raw,
    key: "protein",
    min: 0,
    max: 1000,
    required: !partial,
    errors,
    target: data,
  });
  parseNumberField({
    raw,
    key: "carbs",
    min: 0,
    max: 1500,
    required: false,
    errors,
    target: data,
  });
  parseNumberField({
    raw,
    key: "fats",
    min: 0,
    max: 500,
    required: false,
    errors,
    target: data,
  });
  parseNumberField({
    raw,
    key: "waterLiters",
    min: 0,
    max: 15,
    required: false,
    errors,
    target: data,
  });

  if (!partial || raw.carbs !== undefined) {
    if (data.carbs === undefined && raw.carbs === undefined) {
      data.carbs = 0;
    }
  }

  if (!partial || raw.fats !== undefined) {
    if (data.fats === undefined && raw.fats === undefined) {
      data.fats = 0;
    }
  }

  if (!partial || raw.waterLiters !== undefined) {
    if (data.waterLiters === undefined && raw.waterLiters === undefined) {
      data.waterLiters = 0;
    }
  }

  if (errors.length === 0) {
    warnings.push(...getNutritionWarnings(data));
    const mismatch = getNutritionMacroMismatch(data);
    if (mismatch && mismatch.difference > mismatch.hardLimit) {
      addError(
        errors,
        "calories",
        `Calories (${data.calories}) are too far from the entered macros (about ${Math.round(mismatch.expectedCalories)} kcal). Correct the values before saving this meal.`,
      );
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    data,
  };
}

function validateWorkoutInput(raw = {}, { partial = false } = {}) {
  const errors = [];
  const data = {};
  const allowedIntensity = ["Low", "Medium", "High", "Max"];
  const focus = parseText(raw.focus);
  const hasFocus = raw.focus !== undefined;
  const hasExercises = raw.exercises !== undefined;
  const shouldRequireLegacyCoreFields = !partial && !hasExercises;

  if (!partial || hasFocus) {
    if (!focus) {
      addError(errors, "focus", "focus is required.");
    } else if (focus.length > 120) {
      addError(errors, "focus", "focus must be 120 characters or fewer.");
    } else {
      data.focus = focus;
    }
  }

  parseNumberField({
    raw,
    key: "sets",
    min: 1,
    max: 100,
    integer: true,
    required: shouldRequireLegacyCoreFields,
    errors,
    target: data,
  });
  parseNumberField({
    raw,
    key: "reps",
    min: 1,
    max: 300,
    integer: true,
    required: shouldRequireLegacyCoreFields,
    errors,
    target: data,
  });
  parseNumberField({
    raw,
    key: "weightLifted",
    min: 0,
    max: 2000,
    required: false,
    errors,
    target: data,
  });
  parseNumberField({
    raw,
    key: "durationMinutes",
    min: 1,
    max: 720,
    required: false,
    errors,
    target: data,
  });

  if (hasExercises) {
    if (!Array.isArray(raw.exercises)) {
      addError(errors, "exercises", "exercises must be an array.");
    } else if (raw.exercises.length === 0) {
      addError(errors, "exercises", "Add at least one exercise.");
    } else if (raw.exercises.length > 30) {
      addError(errors, "exercises", "A session can have at most 30 exercises.");
    } else {
      const exercises = [];

      raw.exercises.forEach((exercise, index) => {
        const fieldPrefix = `exercises[${index}]`;
        if (!exercise || typeof exercise !== "object") {
          addError(errors, fieldPrefix, `${fieldPrefix} must be a valid object.`);
          return;
        }

        const name = parseText(exercise.name);
        const bodyRegion = parseText(exercise.bodyRegion || "");
        let sets = parseInteger(exercise.sets);
        let reps = parseNumber(exercise.reps);
        let weightLifted = parseNumber(exercise.weightLifted);
        const restSecondsRaw = exercise.restSeconds;
        const restSeconds =
          restSecondsRaw === undefined || restSecondsRaw === null || restSecondsRaw === ""
            ? null
            : parseInteger(restSecondsRaw);
        const hasSetLogs = exercise.setLogs !== undefined;
        const normalizedSetLogs = [];

        if (!name) {
          addError(errors, `${fieldPrefix}.name`, "Exercise name is required.");
        } else if (name.length > 80) {
          addError(errors, `${fieldPrefix}.name`, "Exercise name must be 80 characters or fewer.");
        }

        if (bodyRegion && bodyRegion.length > 100) {
          addError(errors, `${fieldPrefix}.bodyRegion`, "bodyRegion must be 100 characters or fewer.");
        }

        if (hasSetLogs) {
          if (!Array.isArray(exercise.setLogs)) {
            addError(errors, `${fieldPrefix}.setLogs`, "setLogs must be an array.");
          } else if (exercise.setLogs.length === 0) {
            addError(errors, `${fieldPrefix}.setLogs`, "Add at least one set log.");
          } else if (exercise.setLogs.length > 100) {
            addError(errors, `${fieldPrefix}.setLogs`, "An exercise can have at most 100 set logs.");
          } else {
            exercise.setLogs.forEach((setLog, setIndex) => {
              const setField = `${fieldPrefix}.setLogs[${setIndex}]`;
              if (!setLog || typeof setLog !== "object") {
                addError(errors, setField, `${setField} must be a valid object.`);
                return;
              }

              const setReps = parseInteger(setLog.reps);
              const setWeight = parseNumber(setLog.weightLifted);

              if (setReps === null || setReps < 1 || setReps > 300) {
                addError(errors, `${setField}.reps`, "reps must be an integer between 1 and 300.");
              }
              if (setWeight === null || setWeight < 0 || setWeight > 2000) {
                addError(errors, `${setField}.weightLifted`, "weightLifted must be between 0 and 2000.");
              }

              if (setReps !== null && setReps >= 1 && setReps <= 300 && setWeight !== null && setWeight >= 0 && setWeight <= 2000) {
                normalizedSetLogs.push({
                  reps: setReps,
                  weightLifted: setWeight,
                });
              }
            });
          }
        }

        if (restSeconds !== null && (restSeconds < 0 || restSeconds > 1800)) {
          addError(errors, `${fieldPrefix}.restSeconds`, "restSeconds must be between 0 and 1800.");
        }

        if (!hasSetLogs) {
          if (sets === null || sets < 1 || sets > 100) {
            addError(errors, `${fieldPrefix}.sets`, "sets must be an integer between 1 and 100.");
          }

          const parsedLegacyReps = parseInteger(exercise.reps);
          if (parsedLegacyReps === null || parsedLegacyReps < 1 || parsedLegacyReps > 300) {
            addError(errors, `${fieldPrefix}.reps`, "reps must be an integer between 1 and 300.");
          } else {
            reps = parsedLegacyReps;
          }

          if (weightLifted === null || weightLifted < 0 || weightLifted > 2000) {
            addError(errors, `${fieldPrefix}.weightLifted`, "weightLifted must be a number between 0 and 2000.");
          }
        } else if (normalizedSetLogs.length > 0) {
          const totalSets = normalizedSetLogs.length;
          const totalReps = normalizedSetLogs.reduce((sum, setLog) => sum + setLog.reps, 0);
          const totalSetWeight = normalizedSetLogs.reduce((sum, setLog) => sum + setLog.weightLifted, 0);
          sets = totalSets;
          reps = totalSets > 0 ? totalReps / totalSets : 0;
          weightLifted = totalSets > 0 ? totalSetWeight / totalSets : 0;
        }

        if (errors.length > 0) {
          return;
        }

        exercises.push({
          name,
          bodyRegion: bodyRegion || "Other",
          sets,
          reps,
          weightLifted,
          ...(normalizedSetLogs.length > 0 ? { setLogs: normalizedSetLogs } : {}),
          ...(restSeconds !== null ? { restSeconds } : {}),
        });
      });

      if (exercises.length > 0) {
        const totalSets = exercises.reduce((sum, entry) => sum + entry.sets, 0);
        const totalReps = exercises.reduce((sum, entry) => {
          if (Array.isArray(entry.setLogs) && entry.setLogs.length > 0) {
            return sum + entry.setLogs.reduce((entryReps, setLog) => entryReps + setLog.reps, 0);
          }

          return sum + (entry.sets * entry.reps);
        }, 0);
        const heaviestLift = exercises.reduce((maxValue, entry) => {
          if (Array.isArray(entry.setLogs) && entry.setLogs.length > 0) {
            const maxSetWeight = entry.setLogs.reduce((setMax, setLog) => Math.max(setMax, setLog.weightLifted), 0);
            return Math.max(maxValue, maxSetWeight);
          }

          return Math.max(maxValue, entry.weightLifted);
        }, 0);
        const totalSetWeightKg = exercises.reduce((sum, entry) => sum + entry.sets * entry.weightLifted, 0);
        const totalLoadKg = exercises.reduce((sum, entry) => sum + (Array.isArray(entry.setLogs) && entry.setLogs.length > 0 ? entry.setLogs.reduce((setSum, setLog) => setSum + setLog.reps * setLog.weightLifted, 0) : entry.sets * entry.reps * entry.weightLifted), 0);
        const averageSetWeightKg = totalSets > 0 ? totalSetWeightKg / totalSets : 0;
        const uniqueRegions = [...new Set(exercises.map((entry) => entry.bodyRegion).filter(Boolean))];

        data.exercises = exercises;
        data.sets = totalSets;
        data.reps = Math.round((totalReps + Number.EPSILON) * 100) / 100;
        data.weightLifted = Math.round((heaviestLift + Number.EPSILON) * 100) / 100;
        data.totalLoadKg = Math.round((totalLoadKg + Number.EPSILON) * 100) / 100;
        data.averageSetWeightKg = Math.round((averageSetWeightKg + Number.EPSILON) * 100) / 100;

        if (data.bodyRegion === undefined) {
          data.bodyRegion = uniqueRegions.length === 1 ? uniqueRegions[0] : "Mixed";
        }
      }
    }
  }

  if (raw.bodyRegion !== undefined) {
    const bodyRegion = parseText(raw.bodyRegion);
    if (!bodyRegion) {
      addError(errors, "bodyRegion", "bodyRegion cannot be empty.");
    } else if (bodyRegion.length > 100) {
      addError(errors, "bodyRegion", "bodyRegion must be 100 characters or fewer.");
    } else {
      data.bodyRegion = bodyRegion;
    }
  } else if (!partial && data.bodyRegion === undefined) {
    data.bodyRegion = "Other";
  }

  if (raw.intensity !== undefined) {
    const intensityRaw = parseText(raw.intensity);
    const intensity = intensityRaw
      ? intensityRaw.charAt(0).toUpperCase() + intensityRaw.slice(1).toLowerCase()
      : "";

    if (!intensity) {
      addError(errors, "intensity", "intensity cannot be empty.");
    } else if (intensity.length > 30) {
      addError(errors, "intensity", "intensity must be 30 characters or fewer.");
    } else if (!isAllowedValue(intensity, allowedIntensity)) {
      addError(errors, "intensity", `intensity must be one of: ${allowedIntensity.join(", ")}.`);
    } else {
      data.intensity = intensity;
    }
  } else if (!partial) {
    data.intensity = "Medium";
  }

  if (!hasExercises && data.weightLifted !== undefined && data.sets !== undefined && data.reps !== undefined) {
    data.totalLoadKg = Math.round((data.sets * data.reps * data.weightLifted + Number.EPSILON) * 100) / 100;
    data.averageSetWeightKg = Math.round((data.weightLifted + Number.EPSILON) * 100) / 100;
  }

  return {
    isValid: errors.length === 0,
    errors,
    data,
  };
}

function validateRunningInput(raw = {}, { partial = false } = {}) {
  const errors = [];
  const data = {};

  parseNumberField({
    raw,
    key: "distanceKm",
    min: 0.1,
    max: 300,
    required: !partial,
    errors,
    target: data,
  });
  parseNumberField({
    raw,
    key: "durationMinutes",
    min: 1,
    max: 1440,
    required: false,
    errors,
    target: data,
  });
  parseNumberField({
    raw,
    key: "vo2Max",
    min: 10,
    max: 100,
    required: false,
    errors,
    target: data,
  });

  const hasPace = raw.pace !== undefined;
  const pace = parseText(raw.pace);
  if (!partial || hasPace) {
    if (!pace) {
      addError(errors, "pace", "pace is required.");
    } else if (pace.length > 40) {
      addError(errors, "pace", "pace must be 40 characters or fewer.");
    } else {
      data.pace = pace;
    }
  }

  if (raw.personalRecord !== undefined) {
    const personalRecord = parseBoolean(raw.personalRecord);
    if (personalRecord === null) {
      addError(errors, "personalRecord", "personalRecord must be true or false.");
    } else {
      data.personalRecord = personalRecord;
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    data,
  };
}

function validateSleepInput(raw = {}, { partial = false } = {}) {
  const errors = [];
  const data = {};

  parseNumberField({
    raw,
    key: "hours",
    min: 0.1,
    max: 24,
    required: !partial,
    errors,
    target: data,
  });

  if (raw.note !== undefined) {
    const note = parseText(raw.note);
    if (note.length > 400) {
      addError(errors, "note", "note must be 400 characters or fewer.");
    } else {
      data.note = note;
    }
  }

  // Undo-delete restores an entry on its original date; future dates rejected.
  if (raw.loggedAt !== undefined) {
    const loggedAt = new Date(raw.loggedAt);
    if (Number.isNaN(loggedAt.getTime()) || loggedAt.getTime() > Date.now()) {
      addError(errors, "loggedAt", "loggedAt must be a valid past date.");
    } else {
      data.loggedAt = loggedAt;
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    data,
  };
}

function validateProfileInput(raw = {}) {
  const errors = [];
  const data = {};
  const profile = raw.profile && typeof raw.profile === "object" ? raw.profile : raw;
  const allowedSex = ["male", "female", "other"];
  const allowedActivity = ["sedentary", "light", "moderate", "high", "elite"];
  const allowedGoal = ["fat_loss", "maintenance", "muscle_gain", "endurance"];
  const allowedPreference = ["none", "vegetarian", "vegan", "pescatarian", "keto"];

  if (raw.name !== undefined) {
    const name = parseText(raw.name);
    if (!name) {
      addError(errors, "name", "name cannot be empty.");
    } else if (name.length > 80) {
      addError(errors, "name", "name must be 80 characters or fewer.");
    } else {
      data.name = name;
    }
  }

  const profileData = {};
  const stringFieldRules = [
    { key: "sport", max: 80 },
    { key: "goalsSummary", max: 350 },
    { key: "recentIllness", max: 350 },
    { key: "recentInjuries", max: 350 },
    { key: "medicalNotes", max: 500 },
  ];

  for (const field of stringFieldRules) {
    if (profile[field.key] !== undefined) {
      const text = parseText(profile[field.key]);
      if (text.length > field.max) {
        addError(errors, field.key, `${field.key} must be ${field.max} characters or fewer.`);
      } else {
        profileData[field.key] = text;
      }
    }
  }

  parseNumberField({
    raw: profile,
    key: "age",
    min: 12,
    max: 90,
    integer: true,
    required: false,
    errors,
    target: profileData,
  });
  parseNumberField({
    raw: profile,
    key: "weight",
    min: 25,
    max: 250,
    required: false,
    errors,
    target: profileData,
  });
  parseNumberField({
    raw: profile,
    key: "height",
    min: 120,
    max: 230,
    required: false,
    errors,
    target: profileData,
  });
  parseNumberField({
    raw: profile,
    key: "bodyFatPercent",
    min: 2,
    max: 70,
    required: false,
    errors,
    target: profileData,
  });

  if (profile.sex !== undefined) {
    const sex = parseText(profile.sex).toLowerCase();
    if (!isAllowedValue(sex, allowedSex)) {
      addError(errors, "sex", `sex must be one of: ${allowedSex.join(", ")}.`);
    } else {
      profileData.sex = sex;
    }
  }

  if (profile.activityLevel !== undefined) {
    const activityLevel = parseText(profile.activityLevel).toLowerCase();
    if (!isAllowedValue(activityLevel, allowedActivity)) {
      addError(
        errors,
        "activityLevel",
        `activityLevel must be one of: ${allowedActivity.join(", ")}.`
      );
    } else {
      profileData.activityLevel = activityLevel;
    }
  }

  if (profile.goalType !== undefined) {
    const goalType = parseText(profile.goalType).toLowerCase();
    if (!isAllowedValue(goalType, allowedGoal)) {
      addError(errors, "goalType", `goalType must be one of: ${allowedGoal.join(", ")}.`);
    } else {
      profileData.goalType = goalType;
    }
  }

  if (profile.dietaryPreference !== undefined) {
    const dietaryPreference = parseText(profile.dietaryPreference).toLowerCase();
    if (!isAllowedValue(dietaryPreference, allowedPreference)) {
      addError(
        errors,
        "dietaryPreference",
        `dietaryPreference must be one of: ${allowedPreference.join(", ")}.`
      );
    } else {
      profileData.dietaryPreference = dietaryPreference;
    }
  }

  if (profile.allergies !== undefined) {
    const allergies = parseStringList(profile.allergies);
    if (allergies.some((entry) => entry.length > 50)) {
      addError(errors, "allergies", "Each allergy entry must be 50 characters or fewer.");
    } else {
      profileData.allergies = allergies;
    }
  }

  if (Object.keys(profileData).length > 0) {
    data.profile = profileData;
  }

  return {
    isValid: errors.length === 0,
    errors,
    data,
  };
}

function validateGoalInput(raw = {}) {
  const errors = [];
  const data = {};
  const allowedCategories = ["protein", "calories", "gym", "running", "bodyWeight", "strength"];
  const title = parseText(raw.title);
  const category = parseText(raw.category);
  const unit = parseText(raw.unit);

  if (!title) addError(errors, "title", "title is required.");
  else if (title.length > 120) addError(errors, "title", "title must be 120 characters or fewer.");
  else data.title = title;

  if (!isAllowedValue(category, allowedCategories)) {
    addError(errors, "category", `category must be one of: ${allowedCategories.join(", ")}.`);
  } else {
    data.category = category;
  }

  parseNumberField({ raw, key: "targetValue", min: 0, max: 100000, required: true, errors, target: data });
  parseNumberField({ raw, key: "currentValue", min: 0, max: 100000, required: false, errors, target: data });

  if (!unit) addError(errors, "unit", "unit is required.");
  else if (unit.length > 20) addError(errors, "unit", "unit must be 20 characters or fewer.");
  else data.unit = unit;

  if (raw.deadline !== undefined && raw.deadline !== "") {
    const deadline = new Date(raw.deadline);
    if (Number.isNaN(deadline.getTime())) addError(errors, "deadline", "deadline must be a valid date.");
    else data.deadline = deadline;
  }

  return { isValid: errors.length === 0, errors, data };
}

function validateCommunityPostInput(raw = {}) {
  const errors = [];
  const content = parseText(raw.content);

  if (!content) addError(errors, "content", "content is required.");
  else if (content.length > 1000) addError(errors, "content", "content must be 1000 characters or fewer.");

  return {
    isValid: errors.length === 0,
    errors,
    data: content ? { content } : {},
  };
}

function validateBiomarkerInput(raw = {}) {
  const errors = [];
  const data = {};
  const fields = [
    { key: "hemoglobin", max: 30 },
    { key: "hematocrit", max: 100 },
    { key: "rbc", max: 100 },
    { key: "mcv", max: 200 },
    { key: "mch", max: 200 },
    { key: "mchc", max: 200 },
    { key: "mpv", max: 200 },
    { key: "rdw", max: 200 },
    { key: "wbc", max: 500 },
    { key: "platelets", max: 2000 },
    { key: "neutrophils", max: 100 },
    { key: "lymphocytes", max: 100 },
    { key: "monocytes", max: 100 },
    { key: "eosinophils", max: 100 },
    { key: "basophils", max: 100 },
    { key: "absoluteNeutrophilCount", max: 500 },
    { key: "absoluteLymphocyteCount", max: 500 },
    { key: "absoluteMonocyteCount", max: 500 },
    { key: "absoluteEosinophilCount", max: 500 },
    { key: "absoluteBasophilCount", max: 500 },
    { key: "serumIron", max: 1000 },
    { key: "tibc", max: 2000 },
    { key: "transferrinSaturation", max: 100 },
    { key: "ferritin", max: 10000 },
    { key: "vitaminD", max: 1000 },
    { key: "vitaminB12", max: 10000 },
    { key: "folate", max: 1000 },
    { key: "tsh", max: 100 },
    { key: "freeT4", max: 100 },
    { key: "glucose", max: 2000 },
    { key: "hba1c", max: 30 },
    { key: "creatinine", max: 30 },
    { key: "egfr", max: 500 },
    { key: "ast", max: 10000 },
    { key: "alt", max: 10000 },
    { key: "cortisol", max: 10000 },
    { key: "testosterone", max: 10000 },
  ];

  for (const field of fields) {
    parseNumberField({ raw, key: field.key, min: 0, max: field.max, errors, target: data });
  }

  if (raw.date !== undefined && raw.date !== "") {
    const date = new Date(raw.date);
    if (Number.isNaN(date.getTime())) addError(errors, "date", "date must be a valid date.");
    else data.date = date;
  }

  if (raw.collectionTime !== undefined && raw.collectionTime !== "") {
    const collectionTime = new Date(raw.collectionTime);
    if (Number.isNaN(collectionTime.getTime())) addError(errors, "collectionTime", "collectionTime must be a valid date and time.");
    else data.collectionTime = collectionTime;
  }

  if (raw.fasting !== undefined && raw.fasting !== "") {
    const fasting = parseBoolean(raw.fasting);
    if (fasting === null) addError(errors, "fasting", "fasting must be true or false.");
    else data.fasting = fasting;
  }

  for (const key of ["patientName", "labName", "source", "importSource", "sampleType", "referenceRangeNotes"]) {
    if (raw[key] === undefined) continue;
    const value = parseText(raw[key]);
    const maxLength = key === "referenceRangeNotes" ? 1000 : 120;
    if (value.length > maxLength) addError(errors, key, `${key} must be ${maxLength} characters or fewer.`);
    else data[key] = value;
  }

  if (raw.units !== undefined) {
    const allowedUnitFields = new Set(fields.map((field) => field.key));
    if (!raw.units || typeof raw.units !== "object" || Array.isArray(raw.units)) {
      addError(errors, "units", "units must be an object.");
    } else {
      data.units = {};
      for (const [key, value] of Object.entries(raw.units)) {
        if (!allowedUnitFields.has(key)) continue;
        const unit = parseText(value);
        if (unit.length > 40) addError(errors, `units.${key}`, "unit must be 40 characters or fewer.");
        else if (unit) data.units[key] = unit;
      }
    }
  }

  if (raw.markerFindings !== undefined) {
    const allowedMarkerFields = new Set(fields.map((field) => field.key));
    const allowedConfidence = new Set(["high", "medium", "low"]);
    const allowedPlausibility = new Set(["within_range", "outside_range", "unknown"]);

    if (!raw.markerFindings || typeof raw.markerFindings !== "object" || Array.isArray(raw.markerFindings)) {
      addError(errors, "markerFindings", "markerFindings must be an object.");
    } else {
      data.markerFindings = {};
      for (const [key, rawFinding] of Object.entries(raw.markerFindings)) {
        if (!allowedMarkerFields.has(key)) {
          addError(errors, `markerFindings.${key}`, "Unknown biomarker finding.");
          continue;
        }
        if (!rawFinding || typeof rawFinding !== "object" || Array.isArray(rawFinding)) {
          addError(errors, `markerFindings.${key}`, "Each biomarker finding must be an object.");
          continue;
        }

        const finding = {};
        const value = parseText(rawFinding.value);
        const unit = parseText(rawFinding.unit);
        const sourceSnippet = parseText(rawFinding.sourceSnippet);
        const reason = parseText(rawFinding.reason);
        const confidence = parseText(rawFinding.confidence);
        const confidencePercent = rawFinding.confidencePercent === undefined ? null : parseNumber(rawFinding.confidencePercent);
        const plausibility = parseText(rawFinding.plausibility);
        const reviewRequired = parseBoolean(rawFinding.reviewRequired);

        if (!value || value.length > 40) addError(errors, `markerFindings.${key}.value`, "value must be a non-empty string of 40 characters or fewer.");
        else finding.value = value;
        if (!unit || unit.length > 40) addError(errors, `markerFindings.${key}.unit`, "unit must be a non-empty string of 40 characters or fewer.");
        else finding.unit = unit;
        if (rawFinding.observedUnit !== undefined) {
          const observedUnit = parseText(rawFinding.observedUnit);
          if (observedUnit.length > 40) addError(errors, `markerFindings.${key}.observedUnit`, "observedUnit must be 40 characters or fewer.");
          else if (observedUnit) finding.observedUnit = observedUnit;
        }
        if (sourceSnippet.length > 300) addError(errors, `markerFindings.${key}.sourceSnippet`, "sourceSnippet must be 300 characters or fewer.");
        else finding.sourceSnippet = sourceSnippet;
        if (!allowedConfidence.has(confidence)) addError(errors, `markerFindings.${key}.confidence`, "confidence must be high, medium, or low.");
        else finding.confidence = confidence;
        if (rawFinding.confidencePercent !== undefined) {
          if (confidencePercent === null || confidencePercent < 0 || confidencePercent > 100) addError(errors, `markerFindings.${key}.confidencePercent`, "confidencePercent must be a number from 0 to 100.");
          else finding.confidencePercent = confidencePercent;
        }
        if (!allowedPlausibility.has(plausibility)) addError(errors, `markerFindings.${key}.plausibility`, "plausibility is invalid.");
        else finding.plausibility = plausibility;
        if (reviewRequired === null) addError(errors, `markerFindings.${key}.reviewRequired`, "reviewRequired must be true or false.");
        else finding.reviewRequired = reviewRequired;
        if (reason.length > 240) addError(errors, `markerFindings.${key}.reason`, "reason must be 240 characters or fewer.");
        else finding.reason = reason;

        data.markerFindings[key] = finding;
      }
    }
  }

  if (raw.notes !== undefined) {
    const notes = parseText(raw.notes);
    if (notes.length > 500) addError(errors, "notes", "notes must be 500 characters or fewer.");
    else data.notes = notes;
  }

  if (!fields.some((field) => data[field.key] !== undefined)) {
    addError(errors, "biomarkers", "Add at least one biomarker value.");
  }

  return { isValid: errors.length === 0, errors, data };
}

module.exports = {
  validateNutritionInput,
  validateWorkoutInput,
  validateRunningInput,
  validateSleepInput,
  validateProfileInput,
  validateGoalInput,
  validateCommunityPostInput,
  validateBiomarkerInput,
};
