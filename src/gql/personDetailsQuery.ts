export const personDetailsQuery = `
  query PersonDetails($id: ID!) {
    name(id: $id) {
      nameText {
        text
      }
      credits(
        first: 5000
        filter: { excludeCategories: ["self", "archive_footage"] }
      ) {
        edges {
          node {
            title {
              id
              titleType {
                id
              }
              titleText {
                text
              }
              originalTitleText {
                text
              }
              primaryImage {
                url
                width
                height
                caption {
                  plainText
                }
              }
              releaseYear {
                year
                endYear
              }
              productionStatus {
                currentProductionStage {
                  id
                }
              }
            }
            category {
              text
            }
            ... on Cast {
              characters {
                name
              }
              episodeCredits(last: 1000) {
                yearRange {
                  endYear
                  year
                }
              }
            }
          }
        }
      }
      primaryImage {
        url
        width
        height
        caption {
          plainText
        }
      }
      bio {
        text {
          plainText
        }
      }
      age {
        text
      }
      birthDate {
        dateComponents {
          day
          month
          year
        }
      }
      birthLocation {
        text
      }
      deathDate {
        dateComponents {
          day
          month
          year
        }
      }
      deathLocation {
        text
      }
      deathCause {
        text
      }
      height {
        measurement {
          value
        }
      }
      nickNames {
        text
      }
    }
  }
`;
