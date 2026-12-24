import os


def main(event, context):
    print("bucket:", os.environ["BUCKET"])
    return {"statusCode": 200, "body": "Hello from Lambda"}
