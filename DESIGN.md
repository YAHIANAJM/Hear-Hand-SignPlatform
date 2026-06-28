---
name: Hear Me
colors:
  surface: '#f7f9fb'
  surface-dim: '#d8dadc'
  surface-bright: '#f7f9fb'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f2f4f6'
  surface-container: '#eceef0'
  surface-container-high: '#e6e8ea'
  surface-container-highest: '#e0e3e5'
  on-surface: '#191c1e'
  on-surface-variant: '#454651'
  inverse-surface: '#2d3133'
  inverse-on-surface: '#eff1f3'
  outline: '#757683'
  outline-variant: '#c5c5d3'
  surface-tint: '#4658ac'
  primary: '#000a3f'
  on-primary: '#ffffff'
  primary-container: '#001a72'
  on-primary-container: '#7688e0'
  inverse-primary: '#b9c3ff'
  secondary: '#0061a3'
  on-secondary: '#ffffff'
  secondary-container: '#4da8ff'
  on-secondary-container: '#003b67'
  tertiary: '#000c3c'
  on-tertiary: '#ffffff'
  tertiary-container: '#001d6c'
  on-tertiary-container: '#6a86f6'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#dee1ff'
  primary-fixed-dim: '#b9c3ff'
  on-primary-fixed: '#001258'
  on-primary-fixed-variant: '#2d3f93'
  secondary-fixed: '#d1e4ff'
  secondary-fixed-dim: '#9ecaff'
  on-secondary-fixed: '#001d36'
  on-secondary-fixed-variant: '#00497d'
  tertiary-fixed: '#dde1ff'
  tertiary-fixed-dim: '#b8c4ff'
  on-tertiary-fixed: '#001453'
  on-tertiary-fixed-variant: '#173bab'
  background: '#f7f9fb'
  on-background: '#191c1e'
  surface-variant: '#e0e3e5'
typography:
  display-lg:
    fontFamily: Montserrat
    fontSize: 48px
    fontWeight: '700'
    lineHeight: 56px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Montserrat
    fontSize: 32px
    fontWeight: '600'
    lineHeight: 40px
  headline-lg-mobile:
    fontFamily: Montserrat
    fontSize: 28px
    fontWeight: '600'
    lineHeight: 36px
  body-xl:
    fontFamily: Inter
    fontSize: 20px
    fontWeight: '400'
    lineHeight: 30px
  body-lg:
    fontFamily: Inter
    fontSize: 18px
    fontWeight: '400'
    lineHeight: 28px
  label-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
    letterSpacing: 0.05em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  base: 8px
  xs: 4px
  sm: 12px
  md: 24px
  lg: 48px
  xl: 80px
  gutter: 24px
  margin-mobile: 16px
  margin-desktop: 64px
---

## Brand & Style

The core philosophy of this design system is **Empathetic Tech**. It bridges the gap between silent communication and the hearing world through a visual language that is modern, inclusive, and deeply warm. The brand personality is one of a "reliable companion"—calm, clear, and technologically sophisticated without being cold.

The visual style follows a **Modern / Inclusive** approach, blending the clarity of Minimalism with the depth of subtle Glassmorphism. High-contrast elements ensure accessibility for users with varying visual needs, while the use of soft gradients reflects the fluid nature of communication. The UI should evoke a sense of safety, empowerment, and seamless connection, directly supporting the tagline: "Connecting the silent word."

## Colors

The palette is derived directly from the deep blues and sky gradients of the logo. 

*   **Primary (Deep Navy):** Used for primary typography, headers, and core brand moments to establish authority and trust.
*   **Secondary (Sky Blue):** Used for active states, calls to action, and interactive elements. This color provides a "bright" signal for navigation.
*   **Tertiary (Royal Blue):** Acts as a bridge color for gradients and secondary button states.
*   **Neutral (Surface/Background):** A clean, off-white foundation ensures that blue elements pop and text remains perfectly legible.
*   **Accessibility Note:** Text colors are strictly maintained at a high contrast ratio (minimum 7:1) against background surfaces to ensure maximum readability.

## Typography

This design system prioritizes legibility above all. By utilizing **Montserrat** for headlines, we provide a confident, geometric structure that feels tech-forward. **Inter** is used for all body text and UI labels due to its exceptional x-height and readability on digital screens.

Text sizes are intentionally scaled larger than standard web defaults to accommodate quick scanning and ease of use for a diverse user base. All body text starts at 18px to reduce eye strain.

## Layout & Spacing

The layout utilizes a **12-column fluid grid** for desktop and a **4-column grid** for mobile. A generous spacing rhythm based on an 8px scale ensures the UI feels "breathable" and organized.

*   **Content Focus:** Use large margins (64px+) on desktop to center the user's attention on the communication interface.
*   **Safe Areas:** Mobile layouts must respect a 16px side margin to ensure toggles and buttons are easily reachable by thumbs without accidental triggers.
*   **Information Density:** Low density is preferred. Elements are spaced widely (24px+) to prevent visual clutter, making the app intuitive for users who rely heavily on visual cues.

## Elevation & Depth

Hierarchy is established through **Tonal Layers** and **Ambient Shadows**. Instead of harsh black shadows, this design system uses soft, diffused shadows tinted with the primary navy color at very low opacity (5-10%).

*   **Base Surface:** Pure white or Neutral-50.
*   **Cards/Bubbles:** Elevated by a subtle 1px border in light blue or a soft "Level 1" shadow.
*   **Overlays/Modals:** Utilize a backdrop blur (Glassmorphism) to maintain context of the background while focusing on the task at hand. This creates a "warm" tech feel rather than a flat, sterile one.

## Shapes

The shape language is defined as **Rounded (Level 2)**. 

*   **Standard Radius (8px):** Applied to input fields, cards, and small buttons.
*   **Large Radius (16px):** Applied to chat bubbles and feature containers to make them feel friendly and organic.
*   **Pill Shapes:** Reserved for toggle switches and status chips to distinguish them from rectangular action buttons.

The rounded corners remove visual "sharpness," contributing to the warm and inclusive brand personality.

## Components

### Large Intuitive Toggles
Toggles are a primary interaction point. They should be oversized with a clear track color change (Gray to Sky Blue) and include an icon (e.g., a check or dot) to indicate state change beyond just color.

### Chat Messaging Bubbles
Bubbles should have distinct shapes:
*   **User/Sender:** Deep Navy background with White text, aligned right, with a 16px corner radius (bottom-right corner stays sharp).
*   **Receiver:** Neutral-100 background with Deep Navy text, aligned left, with a 16px corner radius (bottom-left corner stays sharp).

### Feature Cards
Feature cards are white with a subtle 1px Sky Blue border. They should use `headline-lg` for titles and have a clear, large-format icon in the top left.

### Navigation
The navigation should be "Bottom-heavy" on mobile to ensure accessibility. Icons must be accompanied by `label-md` text to ensure no ambiguity in function.

### Input Fields
Inputs use a 16px padding and a 2px stroke when focused. The focus stroke must be Sky Blue to provide a high-visibility indicator of the active typing area.