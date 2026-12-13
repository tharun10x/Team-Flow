package com.teamflow.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
public class UpdateProfileRequest {

    @NotBlank(message = "Name is required")
    @Size(max = 100, message = "Name must be under 100 characters")
    private String name;

    @Size(max = 100, message = "Designation must be under 100 characters")
    private String designation;

    @Size(max = 255, message = "Bio must be 255 characters or fewer") // users.bio is VARCHAR(255)
    private String bio;
}