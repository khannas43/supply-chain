// The conversion from tonnes of APT to tonnes of contained WO₃, in one place. Every figure that depends on it (the per-tonne WO₃ cost in the
// build-up, the comparison table and the decision pack, and the commodity pack's conversion table) reads it from here.
//
// It does not enter any score: the price score compares landed cost per tonne of product with the price reference, so changing this factor
// changes only the per-tonne WO₃ figures that are shown.
export const APT_WO3_FACTOR = 0.88

/** The wording that goes wherever the factor is shown. */
export const APT_WO3_FACTOR_LABEL = 'Prototype assumption. C-01 spec minimum is 0.885.'

/** The factor as a percentage for display, such as 88 or 88.5. */
export const aptWo3Percent = () => Math.round(APT_WO3_FACTOR * 1000) / 10

/** "88% WO₃ in APT. Prototype assumption. C-01 spec minimum is 0.885." */
export const aptWo3Statement = () => `${aptWo3Percent()}% WO₃ in APT. ${APT_WO3_FACTOR_LABEL}`
