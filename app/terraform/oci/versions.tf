# Used once, at image build time, and only when Oracle Cloud is turned on (./install.sh --clouds aws,oci).
# It adds the Oracle Cloud provider to the same local mirror as the providers in ../versions.tf.
terraform {
  required_providers {
    oci = {
      source  = "oracle/oci"
      version = "10.1.0"
    }
  }
}
